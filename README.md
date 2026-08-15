# Milk App

A full-stack milk delivery application with a FastAPI backend and a React + Vite frontend.

## Project Structure

- `backend/` - FastAPI application and APIs
- `frontend/` - React frontend
- `db/` - SQL scripts and DB setup utilities
- `package.json` - root package metadata

## Features

- User authentication and profile management
- Subscription management
- Milk delivery scheduling and billing
- Admin dashboards for orders, billing, and delivery
- Chatbot support
- Razorpay billing integration

## Prerequisites

- Python 3.10+
- Node.js 18+
- npm
- PostgreSQL (if you are using the configured database setup)

## Backend Setup

1. Go to the backend folder:
   ```bash
   cd backend
   ```

2. Create and activate a virtual environment:
   ```bash
   python -m venv .venv
   .venv\Scripts\activate
   ```

3. Install Python dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Start the FastAPI server:
   ```bash
   uvicorn app.main:app --reload
   ```

The API will be available at:

```text
http://127.0.0.1:8000
```

## Frontend Setup

1. Go to the frontend folder:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

The frontend will run using the Vite dev server, typically at:

```text
http://localhost:5173
```

## Environment Variables

Create a `.env` file in the backend root with your configuration values, for example:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/milk_app
SECRET_KEY=your-secret-key
RAZORPAY_KEY_ID=your-key-id
RAZORPAY_KEY_SECRET=your-key-secret
```

## Database Setup

The SQL scripts in the `db/` folder can be used to initialize and seed the system.

## Notes

- The project uses FastAPI for the API layer and React for the client UI.
- Ensure PostgreSQL is running and the database credentials match your environment configuration.

## License

This project is for local development and educational purposes unless otherwise specified.
