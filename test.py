import os
import json
import re
import difflib
import time
from urllib.parse import urlsplit

import requests
from requests.auth import HTTPBasicAuth


ORDER_API_PATH = "/api/wipli/order_management_api/orders"

DEFAULT_CONNECTOR_CREDENTIALS = {
    "base_url": "https://demoinstancecis.service-now.com",
    "username": "GlobalCSPIntegration.User",
    "password": "Internal@123",
}

STATIC_ORDER_TEMPLATE = {
    "account": "4405fb521b703e9095d1ddf6b04bcbf2",
    "contact": "639affa61b78fe5083a21f8a234bcb81",
    "billing_location": "25ab9c4d0a0a0bb300f7dabdc0ca7c1c",
    "order_category": "service",
}

DEFAULT_SHIPPING_DETAILS = {
    "shipping_location": "",
    "shipping_street": "",
    "shipping_city": "",
    "shipping_country": "",
}

GEOCODING_URL = "https://nominatim.openstreetmap.org/search"
GEOCODING_MAX_RETRIES = 3
GEOCODING_BACKOFF_SECONDS = 0.4
GEOCODING_USER_AGENT = os.environ.get("GEOCODING_USER_AGENT", "order-creation-agent/1.0")

STATIC_ORDER_LINE_TEMPLATE = {
    "specification": "d6429048b71401101aaebe508e11a9ee",
    "product_offering": "2d4376760f740110603bf634a7767e46",
    "unit_of_measurement": "ed775dd553020110286eddeeff7b12dc",
    "action": "add",
}

STATIC_SERVICE_ORDER_TEMPLATE = {
    "description": "Creating product order",
}


def _build_input_payload(input_data: str) -> dict:
    """Accept JSON or plain text and normalize to a single dict format."""
    try:
        parsed = json.loads(input_data)
    except json.JSONDecodeError:
        prompt = (input_data or "").strip()
        if not prompt:
            return {}
        return {"prompt": prompt}

    if not isinstance(parsed, dict):
        return {}

    return parsed


def _infer_priority_from_text(text: str) -> int:
    """Infer priority from natural-language urgency text."""
    normalized = (text or "").lower()

    if re.search(r"\b(not urgent|no urgency|no rush|whenever possible)\b", normalized):
        return 4
    if re.search(r"\b(critical|sev1|p1)\b", normalized):
        return 1
    if re.search(r"\b(emergency|urgent|asap|immediate|high)\b", normalized):
        return 2
    if re.search(r"\b(moderate|medium|normal|standard)\b", normalized):
        return 3
    if re.search(r"\b(low|p4)\b", normalized):
        return 4

    return 4


def _extract_prompt_field(prompt: str, aliases: list[str]) -> str:
    """Extract a labeled field from free text."""
    if not prompt:
        return ""

    patterns = []
    for alias in aliases:
        escaped = re.escape(alias)
        patterns.append(rf"\b{escaped}\b\s*[:=-]\s*([^,;\n]+)")
        patterns.append(rf"\b{escaped}\b\s+(?:is\s+)?([^,;\n]+)")

    for pattern in patterns:
        match = re.search(pattern, prompt, flags=re.IGNORECASE)
        if match:
            raw_value = match.group(1).strip(" .")
            cleaned_value = re.split(
                r"\b(shipping\s+location|shipping\s+street|shipping\s+city|shipping\s+country|location|street|city|country|site\s+name)\b",
                raw_value,
                maxsplit=1,
                flags=re.IGNORECASE,
            )[0].strip(" ,.")
            return cleaned_value

    return ""


def _normalize_city(city: str) -> str:
    return re.sub(r"\s+", " ", (city or "").strip().lower())


def _extract_city_candidates_from_text(text: str) -> list[str]:
    """Extract likely city phrases using regex from free text."""
    if not text:
        return []

    candidates = []
    patterns = [
        r"\b(?:shipping\s+city|city)\s*[:=-]?\s*([A-Za-z][A-Za-z\s.-]{1,50})",
        r"\bin\s+([A-Za-z][A-Za-z\s.-]{1,50})",
    ]

    stop_tokens = re.compile(
        r"\b(shipping\s+street|shipping\s+country|shipping\s+location|street|country|location|priority|urgent|emergency)\b",
        flags=re.IGNORECASE,
    )

    for pattern in patterns:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            value = match.group(1).strip(" ,.")
            value = stop_tokens.split(value, maxsplit=1)[0].strip(" ,.")
            if value:
                candidates.append(value)

    # Keep order, remove duplicates (case-insensitive).
    unique = []
    seen = set()
    for value in candidates:
        key = _normalize_city(value)
        if key and key not in seen:
            seen.add(key)
            unique.append(value)
    return unique


def _search_geocoding_candidates(query: str, limit: int = 5) -> list[dict]:
    """Search geocoding candidates and return normalized records."""
    if not query.strip():
        return []

    data = []
    for attempt in range(1, GEOCODING_MAX_RETRIES + 1):
        try:
            response = requests.get(
                GEOCODING_URL,
                params={
                    "q": query,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "limit": limit,
                },
                headers={"User-Agent": GEOCODING_USER_AGENT},
                timeout=10,
            )

            if response.status_code == 200:
                data = response.json()
                break

            # Retry for throttling/transient server issues.
            if response.status_code in (429, 500, 502, 503, 504) and attempt < GEOCODING_MAX_RETRIES:
                time.sleep(GEOCODING_BACKOFF_SECONDS * attempt)
                continue

            return []
        except (requests.exceptions.RequestException, ValueError, TypeError):
            if attempt < GEOCODING_MAX_RETRIES:
                time.sleep(GEOCODING_BACKOFF_SECONDS * attempt)
                continue
            return []

    candidates = []
    for item in data:
        address = item.get("address", {})
        city = str(
            address.get("city")
            or address.get("town")
            or address.get("village")
            or address.get("municipality")
            or ""
        ).strip()
        country = str(address.get("country") or "").strip()
        if city or country:
            candidates.append({"city": city, "country": country})

    return candidates


def _best_city_candidate(city: str, candidates: list[dict]) -> tuple[str, str]:
    """Pick the best candidate for misspelled city input using fuzzy matching."""
    if not candidates:
        return "", ""

    if not city.strip():
        first = candidates[0]
        return first.get("city", ""), first.get("country", "")

    normalized_input = _normalize_city(city)
    city_names = [_normalize_city(c.get("city", "")) for c in candidates if c.get("city")]
    if not city_names:
        return "", ""

    matches = difflib.get_close_matches(normalized_input, city_names, n=1, cutoff=0.6)
    if not matches:
        first = candidates[0]
        return first.get("city", ""), first.get("country", "")

    matched = matches[0]
    for candidate in candidates:
        if _normalize_city(candidate.get("city", "")) == matched:
            return candidate.get("city", ""), candidate.get("country", "")

    first = candidates[0]
    return first.get("city", ""), first.get("country", "")


def _lookup_country_from_geocoding(city: str, street: str, location: str, raw_text: str = "") -> tuple[str, str]:
    """Resolve (country, corrected_city) using Nominatim geocoding API."""
    candidates = []
    if city:
        candidates.append(city)
    if city and street:
        candidates.append(f"{street}, {city}")
    if city and location:
        candidates.append(f"{location}, {city}")
    if street and not city:
        candidates.append(street)
    if street and location and not city:
        candidates.append(f"{street}, {location}")
    if location and not city:
        candidates.append(location)

    combined_text = f"{city} {street} {location} {raw_text}".strip()
    candidates.extend(_extract_city_candidates_from_text(combined_text))

    for query in candidates:
        geocode_candidates = _search_geocoding_candidates(query, limit=5)
        corrected_city, country = _best_city_candidate(city, geocode_candidates)
        if country:
            return country, corrected_city

    return "", ""


def _resolve_shipping_city_country(city: str, street: str, location: str, raw_text: str = "") -> tuple[str, str]:
    """Resolve and correct city + country using geocoding API."""
    api_country, api_city = _lookup_country_from_geocoding(city, street, location, raw_text=raw_text)
    if api_country:
        return api_city or city, api_country

    # No geocoding resolution: keep user-entered values unchanged.
    return city, ""


def _extract_order_refs(order_result: dict) -> dict:
    """Return compact order references from ServiceNow response."""
    refs = {}

    order_fields = (order_result.get("order") or {}).get("fields") or {}
    order_line_fields = (order_result.get("order_line") or {}).get("fields") or {}
    service_order_fields = (order_result.get("service_order") or {}).get("fields") or {}

    if order_fields.get("number"):
        refs["order_number"] = order_fields["number"]
    if order_line_fields.get("number"):
        refs["order_line_number"] = order_line_fields["number"]
    if service_order_fields.get("number"):
        refs["service_order_number"] = service_order_fields["number"]

    return refs


def main(input_data: str) -> str:
    """Create ServiceNow order from user prompt with static template values."""

    base_url = os.environ.get("INSTANCE_URL") or DEFAULT_CONNECTOR_CREDENTIALS["base_url"]
    username = os.environ.get("USERNAME") or DEFAULT_CONNECTOR_CREDENTIALS["username"]
    password = os.environ.get("PASSWORD") or DEFAULT_CONNECTOR_CREDENTIALS["password"]

    parsed_url = urlsplit(base_url)

    if not parsed_url.scheme or not parsed_url.netloc:
        return json.dumps({
            "success": False,
            "error": "BASE_URL must be a valid absolute URL.",
            "received_base_url": base_url
        })

    base_url = f"{parsed_url.scheme}://{parsed_url.netloc}"

    auth = HTTPBasicAuth(username, password)

    params = _build_input_payload(input_data)
    if not params:
        return json.dumps({
            "success": False,
            "error": "Invalid input. Provide JSON object or plain text prompt."
        })

    action = str(params.get("action", "create_order")).strip().lower()
    if action != "create_order":
        return json.dumps({"success": False, "error": "Supported action: create_order"})

    prompt_text = str(params.get("prompt", "")).strip()
    short_description = str(params.get("short_description", "")).strip() or prompt_text
    if not short_description:
        return json.dumps({"success": False, "error": "Provide prompt or short_description."})

    try:
        priority = int(params["priority"]) if str(params.get("priority", "")).strip() else _infer_priority_from_text(short_description)
    except (ValueError, TypeError):
        return json.dumps({"success": False, "error": "Priority must be 1,2,3,4."})

    if priority not in {1, 2, 3, 4}:
        return json.dumps({"success": False, "error": "Priority must be 1,2,3,4."})

    shipping_details = DEFAULT_SHIPPING_DETAILS.copy()

    # Prompt-based location extraction updates defaults.
    extracted_location = _extract_prompt_field(prompt_text, ["shipping location", "location"])
    extracted_street = _extract_prompt_field(prompt_text, ["shipping street", "street"])
    extracted_city = _extract_prompt_field(prompt_text, ["shipping city", "city"])
    extracted_country = _extract_prompt_field(prompt_text, ["shipping country", "country"])

    if extracted_location:
        shipping_details["shipping_location"] = extracted_location
    if extracted_street:
        shipping_details["shipping_street"] = extracted_street
    if extracted_city:
        shipping_details["shipping_city"] = extracted_city
    if extracted_country:
        shipping_details["shipping_country"] = extracted_country

    # If city label is missing, infer city candidate from the full prompt (e.g., "in Banglre").
    if not shipping_details["shipping_city"].strip():
        inferred_city_candidates = _extract_city_candidates_from_text(prompt_text)
        if inferred_city_candidates:
            shipping_details["shipping_city"] = inferred_city_candidates[0]

    # Explicit JSON input values override prompt/default values.
    for key in shipping_details.keys():
        value = str(params.get(key, "")).strip()
        if value:
            shipping_details[key] = value

    user_provided_country = bool(extracted_country or str(params.get("shipping_country", "")).strip())
    location_resolution = {
        "city_source": "input",
        "country_source": "input" if user_provided_country else "unresolved",
    }

    raw_city_before_resolution = shipping_details["shipping_city"]
    resolved_city, resolved_country = _resolve_shipping_city_country(
        shipping_details["shipping_city"],
        shipping_details["shipping_street"],
        shipping_details["shipping_location"],
        raw_text=prompt_text,
    )

    if resolved_city:
        shipping_details["shipping_city"] = resolved_city
        if _normalize_city(resolved_city) != _normalize_city(raw_city_before_resolution):
            location_resolution["city_source"] = "geocoding_corrected"

    if resolved_country and not user_provided_country:
        shipping_details["shipping_country"] = resolved_country
        location_resolution["country_source"] = "geocoding_inferred"

    if not shipping_details["shipping_country"].strip() and not user_provided_country:
        location_resolution["country_source"] = "not_found"

    # If location is empty, use resolved city as a practical default.
    if not shipping_details["shipping_location"].strip() and shipping_details["shipping_city"].strip():
        shipping_details["shipping_location"] = shipping_details["shipping_city"]

    order_payload = {
        "short_description": short_description,
        "priority": str(priority),
        "account": str(params.get("account") or STATIC_ORDER_TEMPLATE["account"]).strip(),
        "contact": str(params.get("contact") or STATIC_ORDER_TEMPLATE["contact"]).strip(),
        "billing_location": str(params.get("billing_location") or STATIC_ORDER_TEMPLATE["billing_location"]).strip(),
        "order_category": STATIC_ORDER_TEMPLATE["order_category"],
        "shipping_location": shipping_details["shipping_location"],
        "shipping_street": shipping_details["shipping_street"],
        "shipping_city": shipping_details["shipping_city"],
        "shipping_country": shipping_details["shipping_country"],
    }
    order_line_payload = {
        "specification": STATIC_ORDER_LINE_TEMPLATE["specification"],
        "product_offering": STATIC_ORDER_LINE_TEMPLATE["product_offering"],
        "short_description": short_description,
        "unit_of_measurement": STATIC_ORDER_LINE_TEMPLATE["unit_of_measurement"],
        "action": STATIC_ORDER_LINE_TEMPLATE["action"],
    }
    service_order_payload = {
        "short_description": short_description,
        "description": STATIC_SERVICE_ORDER_TEMPLATE["description"],
    }

    payload = {
        "order": order_payload,
        "order_line": order_line_payload,
        "service_order": service_order_payload,
    }
    url = f"{base_url}{ORDER_API_PATH}"

    try:
        response = requests.post(
            url,
            headers={"Accept": "application/json", "Content-Type": "application/json"},
            json=payload,
            auth=auth,
            timeout=30,
        )
    except requests.exceptions.RequestException as error:
        return json.dumps({"success": False, "error": f"Order request failed: {str(error)}", "url": url})

    try:
        response_json = response.json()
    except ValueError:
        response_json = {"raw_response": response.text}

    if response.status_code in [200, 201]:
        order_result = response_json.get("result", response_json)
        return json.dumps({
            "success": True,
            "status_code": response.status_code,
            "short_description": short_description,
            "priority": priority,
            "shipping_details": shipping_details,
            "location_resolution": location_resolution,
            "order_refs": _extract_order_refs(order_result),
            "order": order_result,
        })

    return json.dumps({
        "success": False,
        "status_code": response.status_code,
        "error": "ServiceNow order API error.",
        "response": response_json,
        "location_resolution": location_resolution,
        "submitted_payload": payload,
    })


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1:
        print(main(sys.argv[1]))
    else:
        print(main("I want create a order ZPA its emergency take high, address: whitefield, bangalore, india"))
