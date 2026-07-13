import os
from app import create_app
from models import db, Book, Member, Borrowing
from datetime import datetime, timedelta

def seed_database():
    app = create_app()
    with app.app_context():
        # Check if database has any books
        if Book.query.first() is not None:
            print("Database already has data. Skipping seeding.")
            return
            
        print("Seeding database with sample library records...")
        
        # Create Books
        books = [
            Book(title="The Great Gatsby", author="F. Scott Fitzgerald", isbn="9780743273565", genre="Fiction", total_copies=3, available_copies=3),
            Book(title="To Kill a Mockingbird", author="Harper Lee", isbn="9780061120084", genre="Fiction", total_copies=4, available_copies=4),
            Book(title="1984", author="George Orwell", isbn="9780451524935", genre="Dystopian", total_copies=5, available_copies=5),
            Book(title="A Brief History of Time", author="Stephen Hawking", isbn="9780553380163", genre="Science", total_copies=2, available_copies=2),
            Book(title="The Hobbit", author="J.R.R. Tolkien", isbn="9780547928227", genre="Fantasy", total_copies=4, available_copies=4),
            Book(title="Clean Code", author="Robert C. Martin", isbn="9780132350884", genre="Technology", total_copies=2, available_copies=2), # 1 returned borrowing
        ]
        
        # Create Members
        members = [
            Member(name="John Doe", email="john.doe@example.com", phone="123-456-7890"),
            Member(name="Jane Smith", email="jane.smith@example.com", phone="987-654-3210"),
            Member(name="Alice Johnson", email="alice.j@example.com", phone="555-123-4567"),
            Member(name="Bob Kovalski", email="bob.k@example.com", phone="555-987-6543"),
        ]
        
        db.session.add_all(books)
        db.session.add_all(members)
        db.session.commit()
        
        # Query generated records for relations
        john = Member.query.filter_by(email="john.doe@example.com").first()
        jane = Member.query.filter_by(email="jane.smith@example.com").first()
        alice = Member.query.filter_by(email="alice.j@example.com").first()
        
        mockingbird = Book.query.filter_by(title="To Kill a Mockingbird").first()
        orwell = Book.query.filter_by(title="1984").first()
        clean_code = Book.query.filter_by(title="Clean Code").first()
        
        # Create Borrowings
        b1 = Borrowing(
            book_id=mockingbird.id,
            member_id=john.id,
            borrowed_at=datetime.utcnow() - timedelta(days=5),
            due_at=datetime.utcnow() + timedelta(days=9),
            status="borrowed"
        )
        mockingbird.available_copies -= 1
        
        b2 = Borrowing(
            book_id=orwell.id,
            member_id=jane.id,
            borrowed_at=datetime.utcnow() - timedelta(days=2),
            due_at=datetime.utcnow() + timedelta(days=12),
            status="borrowed"
        )
        orwell.available_copies -= 1
        
        b3 = Borrowing(
            book_id=clean_code.id,
            member_id=alice.id,
            borrowed_at=datetime.utcnow() - timedelta(days=10),
            due_at=datetime.utcnow() + timedelta(days=4),
            returned_at=datetime.utcnow() - timedelta(days=3),
            status="returned"
        )
        
        db.session.add_all([b1, b2, b3])
        db.session.commit()
        
        print("Database seeding completed.")

if __name__ == '__main__':
    seed_database()
