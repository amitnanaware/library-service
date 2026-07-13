from flask import Blueprint, request, Response
from datetime import datetime, timedelta
from models import db, Book, Member, Borrowing
import library_pb2
import re

api_bp = Blueprint('api', __name__)

# Helper to validate email format
def is_valid_email(email):
    return re.match(r"[^@]+@[^@]+\.[^@]+", email) is not None

# =========================================================================
# PROTOBUF HELPERS
# =========================================================================

def proto_response(pb_msg, status=200):
    binary_data = pb_msg.SerializeToString()
    return Response(binary_data, status=status, mimetype='application/x-protobuf')

def error_response(message, status=400):
    err_pb = library_pb2.ErrorResponse(error=message)
    return proto_response(err_pb, status=status)

def book_to_proto(book):
    return library_pb2.Book(
        id=book.id,
        title=book.title,
        author=book.author,
        isbn=book.isbn or "",
        genre=book.genre or "",
        total_copies=book.total_copies,
        available_copies=book.available_copies,
        created_at=book.created_at.isoformat() if book.created_at else ""
    )

def member_to_proto(member):
    return library_pb2.Member(
        id=member.id,
        name=member.name,
        email=member.email,
        phone=member.phone or "",
        joined_at=member.joined_at.isoformat() if member.joined_at else ""
    )

def borrowing_to_proto(borrowing):
    return library_pb2.Borrowing(
        id=borrowing.id,
        book_id=borrowing.book_id,
        member_id=borrowing.member_id,
        book=book_to_proto(borrowing.book) if borrowing.book else None,
        member=member_to_proto(borrowing.member) if borrowing.member else None,
        borrowed_at=borrowing.borrowed_at.isoformat() if borrowing.borrowed_at else "",
        due_at=borrowing.due_at.isoformat() if borrowing.due_at else "",
        returned_at=borrowing.returned_at.isoformat() if borrowing.returned_at else "",
        status=borrowing.status
    )

# =========================================================================
# BOOK ENDPOINTS
# =========================================================================

@api_bp.route('/books', methods=['GET'])
def get_books():
    search = request.args.get('search', '').strip()
    genre = request.args.get('genre', '').strip()
    
    query = Book.query
    if search:
        query = query.filter(
            db.or_(
                Book.title.ilike(f'%{search}%'),
                Book.author.ilike(f'%{search}%'),
                Book.isbn.ilike(f'%{search}%')
            )
        )
    if genre:
        query = query.filter(Book.genre.ilike(f'%{genre}%'))
        
    books = query.order_by(Book.title).all()
    
    proto_list = library_pb2.BookList()
    proto_list.books.extend([book_to_proto(b) for b in books])
    return proto_response(proto_list)

@api_bp.route('/books/<int:book_id>', methods=['GET'])
def get_book(book_id):
    book = Book.query.get(book_id)
    if not book:
        return error_response('Book not found', 404)
    return proto_response(book_to_proto(book))

@api_bp.route('/books', methods=['POST'])
def create_book():
    req = library_pb2.BookRequest()
    try:
        req.ParseFromString(request.data)
    except Exception:
        return error_response('Invalid protobuf payload', 400)
    
    # Validations
    if not req.title.strip() or not req.author.strip():
        return error_response('Title and author are required fields', 400)
        
    if req.total_copies < 0:
        return error_response('Total copies must be a non-negative integer', 400)
        
    isbn = req.isbn.strip() or None
    if isbn:
        # Check if ISBN is already used
        existing = Book.query.filter_by(isbn=isbn).first()
        if existing:
            return error_response(f'A book with ISBN {isbn} already exists', 409)

    book = Book(
        title=req.title.strip(),
        author=req.author.strip(),
        isbn=isbn,
        genre=req.genre.strip() or None,
        total_copies=req.total_copies,
        available_copies=req.total_copies
    )
    
    db.session.add(book)
    db.session.commit()
    
    return proto_response(book_to_proto(book), 201)

@api_bp.route('/books/<int:book_id>', methods=['PUT'])
def update_book(book_id):
    book = Book.query.get(book_id)
    if not book:
        return error_response('Book not found', 404)
        
    req = library_pb2.BookRequest()
    try:
        req.ParseFromString(request.data)
    except Exception:
        return error_response('Invalid protobuf payload', 400)
    
    # Check ISBN uniqueness if updated
    isbn = req.isbn.strip() or None
    if isbn and isbn != book.isbn:
        existing = Book.query.filter_by(isbn=isbn).first()
        if existing:
            return error_response(f'A book with ISBN {isbn} already exists', 409)
            
    # Copy count adjustment
    new_total = req.total_copies
    if new_total < 0:
        return error_response('Total copies must be a non-negative integer', 400)
        
    # Calculate difference to update available copies
    diff = new_total - book.total_copies
    new_available = book.available_copies + diff
    
    # Check if this update would make available copies negative
    if new_available < 0:
        borrowed_count = book.total_copies - book.available_copies
        return error_response(f'Cannot reduce total copies below currently borrowed copies ({borrowed_count} out)', 400)
        
    book.total_copies = new_total
    book.available_copies = new_available

    if not req.title.strip():
        return error_response('Title cannot be empty', 400)
    book.title = req.title.strip()
        
    if not req.author.strip():
        return error_response('Author cannot be empty', 400)
    book.author = req.author.strip()
        
    book.genre = req.genre.strip() or None
    book.isbn = isbn

    db.session.commit()
    return proto_response(book_to_proto(book), 200)

@api_bp.route('/books/<int:book_id>', methods=['DELETE'])
def delete_book(book_id):
    book = Book.query.get(book_id)
    if not book:
        return error_response('Book not found', 404)
        
    # Prevent deletion if books are currently borrowed
    active_borrowings = Borrowing.query.filter_by(book_id=book_id, status='borrowed').count()
    if active_borrowings > 0:
        return error_response(f'Cannot delete book. It is currently borrowed by {active_borrowings} member(s).', 400)
        
    db.session.delete(book)
    db.session.commit()
    
    resp_pb = library_pb2.MessageResponse(message=f'Book "{book.title}" was successfully deleted')
    return proto_response(resp_pb, 200)


# =========================================================================
# MEMBER ENDPOINTS
# =========================================================================

@api_bp.route('/members', methods=['GET'])
def get_members():
    search = request.args.get('search', '').strip()
    
    query = Member.query
    if search:
        query = query.filter(
            db.or_(
                Member.name.ilike(f'%{search}%'),
                Member.email.ilike(f'%{search}%'),
                Member.phone.ilike(f'%{search}%')
            )
        )
        
    members = query.order_by(Member.name).all()
    
    proto_list = library_pb2.MemberList()
    proto_list.members.extend([member_to_proto(m) for m in members])
    return proto_response(proto_list)

@api_bp.route('/members/<int:member_id>', methods=['GET'])
def get_member(member_id):
    member = Member.query.get(member_id)
    if not member:
        return error_response('Member not found', 404)
    return proto_response(member_to_proto(member))

@api_bp.route('/members', methods=['POST'])
def create_member():
    req = library_pb2.MemberRequest()
    try:
        req.ParseFromString(request.data)
    except Exception:
        return error_response('Invalid protobuf payload', 400)
    
    # Validations
    if not req.name.strip() or not req.email.strip():
        return error_response('Name and email are required fields', 400)
        
    email = req.email.strip()
    if not is_valid_email(email):
        return error_response('Invalid email format', 400)
        
    # Unique email check
    existing = Member.query.filter_by(email=email).first()
    if existing:
        return error_response(f'A member with email {email} already exists', 409)

    member = Member(
        name=req.name.strip(),
        email=email,
        phone=req.phone.strip() or None
    )
    
    db.session.add(member)
    db.session.commit()
    
    return proto_response(member_to_proto(member), 201)

@api_bp.route('/members/<int:member_id>', methods=['PUT'])
def update_member(member_id):
    member = Member.query.get(member_id)
    if not member:
        return error_response('Member not found', 404)
        
    req = library_pb2.MemberRequest()
    try:
        req.ParseFromString(request.data)
    except Exception:
        return error_response('Invalid protobuf payload', 400)
    
    email = req.email.strip()
    if not email:
        return error_response('Email cannot be empty', 400)
    if not is_valid_email(email):
        return error_response('Invalid email format', 400)
        
    if email != member.email:
        existing = Member.query.filter_by(email=email).first()
        if existing:
            return error_response(f'A member with email {email} already exists', 409)
        member.email = email
            
    if not req.name.strip():
        return error_response('Name cannot be empty', 400)
    member.name = req.name.strip()
        
    member.phone = req.phone.strip() or None

    db.session.commit()
    return proto_response(member_to_proto(member), 200)

@api_bp.route('/members/<int:member_id>', methods=['DELETE'])
def delete_member(member_id):
    member = Member.query.get(member_id)
    if not member:
        return error_response('Member not found', 404)
        
    # Prevent deletion if member currently has active borrowings
    active_borrowings = Borrowing.query.filter_by(member_id=member_id, status='borrowed').count()
    if active_borrowings > 0:
        return error_response(f'Cannot delete member. They currently have {active_borrowings} book(s) borrowed.', 400)
        
    db.session.delete(member)
    db.session.commit()
    
    resp_pb = library_pb2.MessageResponse(message=f'Member "{member.name}" was successfully deleted')
    return proto_response(resp_pb, 200)


# =========================================================================
# BORROWING/RETURNING ENDPOINTS
# =========================================================================

@api_bp.route('/borrowings', methods=['POST'])
def borrow_book():
    req = library_pb2.BorrowRequest()
    try:
        req.ParseFromString(request.data)
    except Exception:
        return error_response('Invalid protobuf payload', 400)
    
    book_id = req.book_id
    member_id = req.member_id
    
    if not book_id or not member_id:
        return error_response('book_id and member_id are required fields', 400)
        
    # Verify book exists
    book = Book.query.get(book_id)
    if not book:
        return error_response('Book not found', 404)
        
    # Verify member exists
    member = Member.query.get(member_id)
    if not member:
        return error_response('Member not found', 404)
        
    # Verify book is available
    if book.available_copies <= 0:
        return error_response(f'No copies of "{book.title}" are currently available for borrowing.', 400)
        
    # Verify member doesn't already have this book borrowed (prevent duplicates)
    already_borrowed = Borrowing.query.filter_by(
        book_id=book_id,
        member_id=member_id,
        status='borrowed'
    ).first()
    
    if already_borrowed:
        return error_response(f'This member already has "{book.title}" checked out.', 400)

    # Record borrowing
    borrowed_at = datetime.utcnow()
    due_at = borrowed_at + timedelta(days=14)
    
    borrowing = Borrowing(
        book_id=book_id,
        member_id=member_id,
        borrowed_at=borrowed_at,
        due_at=due_at,
        status='borrowed'
    )
    
    # Update book copy count
    book.available_copies -= 1
    
    db.session.add(borrowing)
    db.session.commit()
    
    return proto_response(borrowing_to_proto(borrowing), 201)

@api_bp.route('/borrowings/<int:borrowing_id>/return', methods=['POST'])
def return_book(borrowing_id):
    borrowing = Borrowing.query.get(borrowing_id)
    if not borrowing:
        return error_response('Borrowing record not found', 404)
        
    if borrowing.status == 'returned':
        return error_response('This borrowing record has already been marked as returned.', 400)
        
    # Return operation
    borrowing.returned_at = datetime.utcnow()
    borrowing.status = 'returned'
    
    # Increment available copies
    book = Book.query.get(borrowing.book_id)
    if book:
        book.available_copies += 1
        
    db.session.commit()
    
    return proto_response(borrowing_to_proto(borrowing), 200)

@api_bp.route('/borrowings', methods=['GET'])
def get_borrowings():
    status = request.args.get('status', '').strip() # 'borrowed' or 'returned'
    member_id = request.args.get('member_id')
    book_id = request.args.get('book_id')
    
    query = Borrowing.query
    
    if status:
        query = query.filter_by(status=status)
        
    if member_id:
        try:
            query = query.filter_by(member_id=int(member_id))
        except ValueError:
            return error_response('member_id must be an integer', 400)
            
    if book_id:
        try:
            query = query.filter_by(book_id=int(book_id))
        except ValueError:
            return error_response('book_id must be an integer', 400)
            
    borrowings = query.order_by(Borrowing.borrowed_at.desc()).all()
    
    proto_list = library_pb2.BorrowingList()
    proto_list.borrowings.extend([borrowing_to_proto(b) for b in borrowings])
    return proto_response(proto_list)

@api_bp.route('/members/<int:member_id>/borrowings', methods=['GET'])
def get_member_borrowings(member_id):
    member = Member.query.get(member_id)
    if not member:
        return error_response('Member not found', 404)
        
    borrowings = Borrowing.query.filter_by(member_id=member_id).order_by(Borrowing.borrowed_at.desc()).all()
    
    proto_list = library_pb2.BorrowingList()
    proto_list.borrowings.extend([borrowing_to_proto(b) for b in borrowings])
    return proto_response(proto_list)
