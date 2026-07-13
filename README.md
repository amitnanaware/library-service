# Neighborhood Library Management App

A modern, simple, and well-organized web application designed for library staff to manage members, books catalog, and book lending operations. Built using **Python Flask** (backend), **React + Vite** (frontend), and **PostgreSQL** (database).

---

## 🚀 Quick Start with Docker Compose

The easiest way to run the entire stack (database, backend API, and React frontend) is using Docker Compose.

### Prerequisites
- [Docker](https://www.docker.com/get-started) installed on your system.

### Running the Application

1. **Clone the Repository** and navigate to the project directory:
   ```bash
   cd library-service
   ```

2. **Build and Spin Up the Containers**:
   ```bash
   docker compose up --build
   ```

3. **Access the Applications**:
   * **Frontend Web App**: Navigate to [http://localhost:3000](http://localhost:3000)
   * **Backend REST API**: Accessible at [http://localhost:5001/api](http://localhost:5001/api) (Health check: [http://localhost:5001/health](http://localhost:5001/health))

> [!NOTE]
> The database will be **automatically initialized with tables and seeded with sample data** (books, members, and active loan records) on the first start. You can immediately log in and explore the app!

---

## 🛠️ Technology Stack

* **Frontend**: React (SPA), Vite, Vanilla CSS (Premium Slate & Purple design with responsive grid layouts)
* **Backend**: Python 3.11, Flask, Flask-SQLAlchemy (ORM), Flask-CORS
* **Database**: PostgreSQL 15 (Alpine-based)
* **Containerization**: Docker, Nginx (to serve React production build), Docker Compose

---

## 🗄️ Database Schema Design

The PostgreSQL database is organized with three clean, normalized tables:

```mermaid
erDiagram
    books {
        int id PK
        string title
        string author
        string isbn UK
        string genre
        int total_copies
        int available_copies
        datetime created_at
    }
    members {
        int id PK
        string name
        string email UK
        string phone
        datetime joined_at
    }
    borrowings {
        int id PK
        int book_id FK
        int member_id FK
        datetime borrowed_at
        datetime due_at
        datetime returned_at
        string status
    }
    members ||--o{ borrowings : "places"
    books ||--o{ borrowings : "subject of"
```

### Table Details:
1. **`books`**: Stores catalog info. Tracks `total_copies` and `available_copies` dynamically as book loans are processed.
2. **`members`**: Stores library user records. Unique emails are validated.
3. **`borrowings`**: Represents transaction records of borrowings. Links members to books. Tracks borrow date, due date, actual return date, and active/returned status.

---

## 🔌 Protocol Buffers API Endpoints

All endpoints are prefixed with `/api` and communicate using raw binary data serialized via Protocol Buffers.
* **Content-Type**: Requests with payloads must specify `Content-Type: application/x-protobuf`.
* **Accept**: Responses return serialized messages with the same mime-type.
* **Error Model**: Any failed operation (status >= 400) returns an `ErrorResponse` message containing the text of the failure.

### Books Catalog
* `GET /api/books` – Returns a `BookList` of all matches (supports query params `?search=term` & `?genre=type`).
* `POST /api/books` – Creates a new book title. Expects `BookRequest` binary input, returns created `Book`.
* `GET /api/books/<id>` – Returns a `Book` message detail.
* `PUT /api/books/<id>` – Updates book copies/meta. Expects `BookRequest` input, returns modified `Book`.
* `DELETE /api/books/<id>` – Deletes a book (returns `MessageResponse`). Blocked if book is currently checked out.

### Library Members
* `GET /api/members` – Returns a `MemberList` message of members (supports query `?search=name`).
* `POST /api/members` – Registers a new member. Expects `MemberRequest` input, returns created `Member`.
* `GET /api/members/<id>` – Returns a `Member` message.
* `PUT /api/members/<id>` – Edits member data. Expects `MemberRequest` input, returns modified `Member`.
* `DELETE /api/members/<id>` – Deletes a member (returns `MessageResponse`). Blocked if member has active loans.
* `GET /api/members/<id>/borrowings` – Returns a `BorrowingList` containing history for a specific member.

### Lending & Returns
* `POST /api/borrowings` – Records a new book loan.
  * **Payload**: Expects a `BorrowRequest` message containing `book_id` and `member_id`.
  * **Returns**: Created `Borrowing` message.
  * **Validations**: Verifies book/member exists, available copies > 0, and prevents duplicate active loans of the same title by the same member.
* `POST /api/borrowings/<id>/return` – Marks a book loan as returned (returns updated `Borrowing`).
* `GET /api/borrowings` – Returns a `BorrowingList` (supports filters `?status=borrowed|returned`, `?member_id=X`, `?book_id=Y`).

---

## ⚙️ Manual Local Development Setup

If you prefer to run the applications directly on your local system without Docker:

### 1. Backend Setup
1. Navigate to the `backend` folder:
   ```bash
   cd backend
   ```
2. Create and activate a Python virtual environment:
   ```bash
   python3 -m venv venv
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Define your Postgres Database connection string in an environment variable `DATABASE_URL` (defaults to local sqlite/postgres fallback if omitted):
   ```bash
   export DATABASE_URL="postgresql://postgres:postgres@localhost:5434/library"
   ```
5. Seed and run the server:
   ```bash
   python seed.py
   python app.py
   ```
   The backend will run on `http://localhost:5001`.

### 2. Frontend Setup
1. Navigate to the `frontend` folder:
   ```bash
   cd ../frontend
   ```
2. Install Node packages:
   ```bash
   npm install
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
   The frontend dev server will start (usually on `http://localhost:5173`).

---

## 🛡️ Validation & Error Handling

- **Overdue Visual Cues**: Overdue borrowings are colored red on the React dashboard.
- **Copy Management Integrity**: The system checks if `total_copies` can be reduced. If books are currently checked out, reducing total copies below the checked-out count is blocked.
- **Double-Borrowing Protection**: Members cannot borrow multiple copies of the exact same title simultaneously without returning the first copy.
- **Safe Cascade Policies**: Library books/members can only be deleted if they have no active borrowings. Past returned borrowings will cascade delete cleanly.
