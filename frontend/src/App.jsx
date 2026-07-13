import React, { useState, useEffect } from 'react';
import protobuf from 'protobufjs';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

// Dynamic reflection reference for Protocol Buffers
let protoRoot = null;

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [books, setBooks] = useState([]);
  const [members, setMembers] = useState([]);
  const [borrowings, setBorrowings] = useState([]);
  
  // Loading & Notification states
  const [loading, setLoading] = useState(true);
  const [protoLoaded, setProtoLoaded] = useState(false);
  const [protoError, setProtoError] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Search states
  const [bookSearch, setBookSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [borrowingFilterStatus, setBorrowingFilterStatus] = useState('');

  // Modals state
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [selectedBook, setSelectedBook] = useState(null); 
  const [bookForm, setBookForm] = useState({ title: '', author: '', isbn: '', genre: '', total_copies: 1 });
  const [modalError, setModalError] = useState(null);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null); 
  const [memberForm, setMemberForm] = useState({ name: '', email: '', phone: '' });

  const [borrowModalOpen, setBorrowModalOpen] = useState(false);
  const [borrowForm, setBorrowForm] = useState({ book_id: '', member_id: '' });

  // Member history modal
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyMember, setHistoryMember] = useState(null);
  const [memberHistory, setMemberHistory] = useState([]);

  // =========================================================================
  // PROTOBUF NETWORKING UTILITY
  // =========================================================================

  const requestProto = async (urlPath, responseTypeName, requestTypeName = null, payload = null, method = 'GET') => {
    const options = { method };
    
    if (payload && requestTypeName && protoRoot) {
      const RequestType = protoRoot.lookupType(requestTypeName);
      
      // Verify payload
      const verifyErr = RequestType.verify(payload);
      if (verifyErr) throw new Error(verifyErr);
      
      // Encode
      const message = RequestType.create(payload);
      options.body = RequestType.encode(message).finish();
      options.headers = { 'Content-Type': 'application/x-protobuf' };
    }
    
    const res = await fetch(`${API_BASE}${urlPath}`, options);
    const arrayBuffer = await res.arrayBuffer();
    const buffer = new Uint8Array(arrayBuffer);
    
    if (!res.ok) {
      if (protoRoot) {
        const ErrorResponse = protoRoot.lookupType("library.ErrorResponse");
        const decoded = ErrorResponse.decode(buffer);
        throw new Error(decoded.error || "Operation failed");
      }
      throw new Error(`HTTP Error: ${res.status}`);
    }
    
    if (responseTypeName && protoRoot) {
      const ResponseType = protoRoot.lookupType(responseTypeName);
      const decodedMsg = ResponseType.decode(buffer);
      return ResponseType.toObject(decodedMsg, {
        keepCase: true,
        defaults: true,
        arrays: true,
        enums: String
      });
    }
    
    return null;
  };

  // =========================================================================
  // DATA FETCHING HOOKS
  // =========================================================================

  useEffect(() => {
    const initProto = async () => {
      try {
        const res = await fetch('/library.proto');
        if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
        const protoText = await res.text();
        
        // Parse the proto file content synchronously
        const parsed = protobuf.parse(protoText, { keepCase: true });
        protoRoot = parsed.root;
        
        setProtoLoaded(true);
        await fetchAllData();
      } catch (err) {
        console.error("Failed to load protobuf schema:", err);
        setProtoError("Failed to initialize Protocol Buffers API context.");
        setLoading(false);
      }
    };

    initProto();
  }, []);

  const fetchAllData = async () => {
    setLoading(true);
    try {
      await Promise.all([
        fetchBooks(),
        fetchMembers(),
        fetchBorrowings()
      ]);
      setError(null);
    } catch (err) {
      console.error(err);
      setError('Failed to fetch initial library data. Check if backend is running.');
    } finally {
      setLoading(false);
    }
  };

  const fetchBooks = async (searchStr = '') => {
    try {
      const decoded = await requestProto(`/books?search=${encodeURIComponent(searchStr)}`, "library.BookList");
      setBooks(decoded.books || []);
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const fetchMembers = async (searchStr = '') => {
    try {
      const decoded = await requestProto(`/members?search=${encodeURIComponent(searchStr)}`, "library.MemberList");
      setMembers(decoded.members || []);
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const fetchBorrowings = async (status = '') => {
    try {
      const decoded = await requestProto(`/borrowings?status=${status}`, "library.BorrowingList");
      setBorrowings(decoded.borrowings || []);
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  // Trigger search actions
  useEffect(() => {
    if (!protoLoaded) return;
    const timer = setTimeout(() => {
      fetchBooks(bookSearch).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [bookSearch, protoLoaded]);

  useEffect(() => {
    if (!protoLoaded) return;
    const timer = setTimeout(() => {
      fetchMembers(memberSearch).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [memberSearch, protoLoaded]);

  useEffect(() => {
    if (!protoLoaded) return;
    fetchBorrowings(borrowingFilterStatus).catch(() => {});
  }, [borrowingFilterStatus, protoLoaded]);

  const showNotification = (msg, isSuccess = true) => {
    if (isSuccess) {
      setSuccess(msg);
      setError(null);
    } else {
      setError(msg);
      setSuccess(null);
    }
    setTimeout(() => {
      setSuccess(null);
      setError(null);
    }, 5000);
  };

  // =========================================================================
  // BOOK CRUD HANDLERS
  // =========================================================================
  const handleOpenBookModal = (book = null) => {
    setModalError(null);
    if (book) {
      setSelectedBook(book);
      setBookForm({
        title: book.title,
        author: book.author,
        isbn: book.isbn || '',
        genre: book.genre || '',
        total_copies: book.total_copies
      });
    } else {
      setSelectedBook(null);
      setBookForm({ title: '', author: '', isbn: '', genre: '', total_copies: 1 });
    }
    setBookModalOpen(true);
  };

  const handleBookSubmit = async (e) => {
    e.preventDefault();
    if (!bookForm.title || !bookForm.author) {
      setModalError('Title and Author are required');
      return;
    }

    try {
      const url = selectedBook ? `/books/${selectedBook.id}` : `/books`;
      const method = selectedBook ? 'PUT' : 'POST';
      
      const payload = {
        title: bookForm.title,
        author: bookForm.author,
        isbn: bookForm.isbn || '',
        genre: bookForm.genre || '',
        total_copies: parseInt(bookForm.total_copies) || 0
      };
      
      const data = await requestProto(url, "library.Book", "library.BookRequest", payload, method);

      showNotification(`Book "${data.title}" successfully ${selectedBook ? 'updated' : 'added'}`);
      setBookModalOpen(false);
      fetchBooks(bookSearch).catch(() => {});
      fetchBorrowings(borrowingFilterStatus).catch(() => {});
    } catch (err) {
      setModalError(err.message || 'Operation failed');
    }
  };

  const handleBookDelete = async (bookId, title) => {
    if (!window.confirm(`Are you sure you want to delete "${title}"?`)) return;
    try {
      const data = await requestProto(`/books/${bookId}`, "library.MessageResponse", null, null, 'DELETE');
      showNotification(data.message || 'Book deleted');
      fetchBooks(bookSearch).catch(() => {});
    } catch (err) {
      showNotification(err.message || 'Failed to delete book', false);
    }
  };

  // =========================================================================
  // MEMBER CRUD HANDLERS
  // =========================================================================
  const handleOpenMemberModal = (member = null) => {
    setModalError(null);
    if (member) {
      setSelectedMember(member);
      setMemberForm({
        name: member.name,
        email: member.email,
        phone: member.phone || ''
      });
    } else {
      setSelectedMember(null);
      setMemberForm({ name: '', email: '', phone: '' });
    }
    setMemberModalOpen(true);
  };

  const handleMemberSubmit = async (e) => {
    e.preventDefault();
    if (!memberForm.name || !memberForm.email) {
      setModalError('Name and Email are required');
      return;
    }

    try {
      const url = selectedMember ? `/members/${selectedMember.id}` : `/members`;
      const method = selectedMember ? 'PUT' : 'POST';
      
      const payload = {
        name: memberForm.name,
        email: memberForm.email,
        phone: memberForm.phone || ''
      };
      
      const data = await requestProto(url, "library.Member", "library.MemberRequest", payload, method);

      showNotification(`Member "${data.name}" successfully ${selectedMember ? 'updated' : 'registered'}`);
      setMemberModalOpen(false);
      fetchMembers(memberSearch).catch(() => {});
    } catch (err) {
      setModalError(err.message || 'Operation failed');
    }
  };

  const handleMemberDelete = async (memberId, name) => {
    if (!window.confirm(`Are you sure you want to delete member "${name}"?`)) return;
    try {
      const data = await requestProto(`/members/${memberId}`, "library.MessageResponse", null, null, 'DELETE');
      showNotification(data.message || 'Member deleted');
      fetchMembers(memberSearch).catch(() => {});
    } catch (err) {
      showNotification(err.message || 'Failed to delete member', false);
    }
  };

  const handleViewHistory = async (member) => {
    try {
      const decoded = await requestProto(`/members/${member.id}/borrowings`, "library.BorrowingList");
      setMemberHistory(decoded.borrowings || []);
      setHistoryMember(member);
      setHistoryModalOpen(true);
    } catch (err) {
      showNotification(err.message || 'Failed to retrieve borrowing history', false);
    }
  };

  // =========================================================================
  // BORROWING HANDLERS
  // =========================================================================
  const handleOpenBorrowModal = () => {
    setModalError(null);
    const availableBooks = books.filter(b => b.available_copies > 0);
    setBorrowForm({
      book_id: availableBooks[0]?.id || '',
      member_id: members[0]?.id || ''
    });
    setBorrowModalOpen(true);
  };

  const handleBorrowSubmit = async (e) => {
    e.preventDefault();
    if (!borrowForm.book_id || !borrowForm.member_id) {
      setModalError('Please select both a book and a member');
      return;
    }

    try {
      const payload = {
        book_id: parseInt(borrowForm.book_id),
        member_id: parseInt(borrowForm.member_id)
      };
      
      await requestProto('/borrowings', "library.Borrowing", "library.BorrowRequest", payload, 'POST');

      showNotification('Book borrowing recorded successfully');
      setBorrowModalOpen(false);
      fetchBooks(bookSearch).catch(() => {});
      fetchBorrowings(borrowingFilterStatus).catch(() => {});
    } catch (err) {
      setModalError(err.message || 'Borrow request failed');
    }
  };

  const handleReturnBook = async (borrowingId) => {
    try {
      await requestProto(`/borrowings/${borrowingId}/return`, "library.Borrowing", null, null, 'POST');
      showNotification('Book successfully marked as returned');
      fetchBooks(bookSearch).catch(() => {});
      fetchBorrowings(borrowingFilterStatus).catch(() => {});
    } catch (err) {
      showNotification(err.message || 'Return request failed', false);
    }
  };

  // Helper date formatting
  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  // Dashboard Stats calculation
  const totalBooks = books.reduce((acc, b) => acc + b.total_copies, 0);
  const availableCopies = books.reduce((acc, b) => acc + b.available_copies, 0);
  const activeBorrowingsCount = borrowings.filter(b => b.status === 'borrowed').length;

  if (protoError) {
    return (
      <div className="loading-container">
        <p style={{ color: 'var(--danger)', fontSize: '1.2rem', fontWeight: 600 }}>⚠ {protoError}</p>
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Sidebar Nav */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">📚</div>
          <span className="brand-name">Neighborhood Library</span>
        </div>
        
        <ul className="nav-menu">
          <li className="nav-item">
            <button 
              className={`nav-link ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              <span>🏠</span> Dashboard
            </button>
          </li>
          <li className="nav-item">
            <button 
              className={`nav-link ${activeTab === 'books' ? 'active' : ''}`}
              onClick={() => setActiveTab('books')}
            >
              <span>📖</span> Books Catalog
            </button>
          </li>
          <li className="nav-item">
            <button 
              className={`nav-link ${activeTab === 'members' ? 'active' : ''}`}
              onClick={() => setActiveTab('members')}
            >
              <span>👥</span> Library Members
            </button>
          </li>
          <li className="nav-item">
            <button 
              className={`nav-link ${activeTab === 'borrowings' ? 'active' : ''}`}
              onClick={() => setActiveTab('borrowings')}
            >
              <span>🔄</span> Lending & Returns
            </button>
          </li>
        </ul>

        <div className="sidebar-footer">
          <p>Version 2.0 (Protobuf)</p>
          <p>© 2026 Local Library</p>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="main-content">
        
        {/* Success/Error Toast notification */}
        {success && <div className="alert alert-success"><span>✓</span> {success}</div>}
        {error && <div className="alert alert-danger"><span>⚠</span> {error}</div>}

        {loading || !protoLoaded ? (
          <div className="loading-container">
            <div className="spinner"></div>
            <p>Loading library systems...</p>
          </div>
        ) : (
          <>
            {/* ========================================================= */}
            {/* DASHBOARD TAB */}
            {/* ========================================================= */}
            {activeTab === 'dashboard' && (
              <div>
                <div className="header-row">
                  <div>
                    <h1 className="page-title">Dashboard</h1>
                    <p className="page-subtitle">Protobuf API Active. Daily library summary.</p>
                  </div>
                  <button className="btn btn-primary" onClick={handleOpenBorrowModal}>
                    <span>+</span> Issue Book
                  </button>
                </div>

                <div className="stats-grid">
                  <div className="stat-card">
                    <div className="stat-icon primary">📚</div>
                    <div>
                      <div className="stat-value">{books.length}</div>
                      <div className="stat-label">Unique Titles</div>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon success">✓</div>
                    <div>
                      <div className="stat-value">{availableCopies} / {totalBooks}</div>
                      <div className="stat-label">Available Copies</div>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon danger">🔄</div>
                    <div>
                      <div className="stat-value">{activeBorrowingsCount}</div>
                      <div className="stat-label">Books Checked Out</div>
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon warning">👥</div>
                    <div>
                      <div className="stat-value">{members.length}</div>
                      <div className="stat-label">Registered Members</div>
                    </div>
                  </div>
                </div>

                <div className="dashboard-grid">
                  {/* Recent Operations */}
                  <div className="recent-box">
                    <div className="recent-box-header">
                      <h3 className="recent-box-title">Recent Activity</h3>
                      <button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('borrowings')}>View All</button>
                    </div>
                    {borrowings.length === 0 ? (
                      <div className="empty-state">No activities recorded yet.</div>
                    ) : (
                      <div className="recent-list">
                        {borrowings.slice(0, 5).map(b => (
                          <div key={b.id} className="recent-item">
                            <div>
                              <div className="item-main-text">
                                {b.member?.name} {b.status === 'returned' ? 'returned' : 'borrowed'} "{b.book?.title}"
                              </div>
                              <div className="item-sub-text">
                                {b.status === 'returned' ? `Returned on ${formatDate(b.returned_at)}` : `Borrowed on ${formatDate(b.borrowed_at)}`}
                              </div>
                            </div>
                            <span className={`badge ${b.status === 'returned' ? 'badge-success' : 'badge-danger'}`}>
                              {b.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quick actions Panel */}
                  <div className="recent-box" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <h3 className="recent-box-title">Quick Tasks</h3>
                    <button className="btn btn-secondary" style={{ justifyContent: 'flex-start' }} onClick={() => handleOpenBookModal()}>
                      <span>➕</span> Add a New Book
                    </button>
                    <button className="btn btn-secondary" style={{ justifyContent: 'flex-start' }} onClick={() => handleOpenMemberModal()}>
                      <span>➕</span> Register New Member
                    </button>
                    <button className="btn btn-secondary" style={{ justifyContent: 'flex-start' }} onClick={handleOpenBorrowModal}>
                      <span>🔄</span> Borrow Operation
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* BOOKS TAB */}
            {/* ========================================================= */}
            {activeTab === 'books' && (
              <div>
                <div className="header-row">
                  <div>
                    <h1 className="page-title">Books Catalog</h1>
                    <p className="page-subtitle">Manage catalog inventory, search, and update copies.</p>
                  </div>
                  <button className="btn btn-primary" onClick={() => handleOpenBookModal()}>
                    <span>+</span> Add Book
                  </button>
                </div>

                <div className="filter-bar">
                  <div className="search-input-wrapper">
                    <span className="search-icon">🔍</span>
                    <input 
                      type="text" 
                      className="search-input" 
                      placeholder="Search books by title, author, or ISBN..."
                      value={bookSearch}
                      onChange={(e) => setBookSearch(e.target.value)}
                    />
                  </div>
                </div>

                {books.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">📖</div>
                    <h3>No books found</h3>
                    <p>Try refining your search or add a new book to the database.</p>
                  </div>
                ) : (
                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>Author</th>
                          <th>Genre</th>
                          <th>ISBN</th>
                          <th>Available / Total Copies</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {books.map(book => (
                          <tr key={book.id}>
                            <td style={{ fontWeight: 600 }}>{book.title}</td>
                            <td>{book.author}</td>
                            <td><span className="badge badge-info">{book.genre || 'General'}</span></td>
                            <td style={{ fontFamily: 'monospace' }}>{book.isbn || '-'}</td>
                            <td>{book.available_copies} / {book.total_copies}</td>
                            <td>
                              <span className={`badge ${book.available_copies > 0 ? 'badge-success' : 'badge-danger'}`}>
                                {book.available_copies > 0 ? 'In Stock' : 'Out of Stock'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button className="btn btn-secondary btn-sm" onClick={() => handleOpenBookModal(book)}>
                                  Edit
                                </button>
                                <button className="btn btn-danger btn-sm" onClick={() => handleBookDelete(book.id, book.title)}>
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ========================================================= */}
            {/* MEMBERS TAB */}
            {/* ========================================================= */}
            {activeTab === 'members' && (
              <div>
                <div className="header-row">
                  <div>
                    <h1 className="page-title">Library Members</h1>
                    <p className="page-subtitle">Manage memberships, contact details, and view checkout histories.</p>
                  </div>
                  <button className="btn btn-primary" onClick={() => handleOpenMemberModal()}>
                    <span>+</span> Register Member
                  </button>
                </div>

                <div className="filter-bar">
                  <div className="search-input-wrapper">
                    <span className="search-icon">🔍</span>
                    <input 
                      type="text" 
                      className="search-input" 
                      placeholder="Search members by name, email, or phone..."
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                    />
                  </div>
                </div>

                {members.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">👥</div>
                    <h3>No members found</h3>
                    <p>Try refining your search or register a new member.</p>
                  </div>
                ) : (
                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Email</th>
                          <th>Phone</th>
                          <th>Joined Date</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {members.map(member => (
                          <tr key={member.id}>
                            <td style={{ fontWeight: 600 }}>{member.name}</td>
                            <td>{member.email}</td>
                            <td>{member.phone || '-'}</td>
                            <td>{formatDate(member.joined_at)}</td>
                            <td>
                              <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button className="btn btn-secondary btn-sm" onClick={() => handleViewHistory(member)}>
                                  History
                                </button>
                                <button className="btn btn-secondary btn-sm" onClick={() => handleOpenMemberModal(member)}>
                                  Edit
                                </button>
                                <button className="btn btn-danger btn-sm" onClick={() => handleMemberDelete(member.id, member.name)}>
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ========================================================= */}
            {/* LENDING / BORROWINGS TAB */}
            {/* ========================================================= */}
            {activeTab === 'borrowings' && (
              <div>
                <div className="header-row">
                  <div>
                    <h1 className="page-title">Lending & Returns</h1>
                    <p className="page-subtitle">Manage borrowings, process returns, and track due dates.</p>
                  </div>
                  <button className="btn btn-primary" onClick={handleOpenBorrowModal}>
                    <span>+</span> New Loan
                  </button>
                </div>

                <div className="filter-bar">
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Filter status:</span>
                  <select 
                    className="select-filter"
                    value={borrowingFilterStatus}
                    onChange={(e) => setBorrowingFilterStatus(e.target.value)}
                  >
                    <option value="">All Loans</option>
                    <option value="borrowed">Currently Borrowed</option>
                    <option value="returned">Returned</option>
                  </select>
                </div>

                {borrowings.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">🔄</div>
                    <h3>No loans found</h3>
                    <p>There are no lending records corresponding to this filter.</p>
                  </div>
                ) : (
                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Book Title</th>
                          <th>Checkout Date</th>
                          <th>Due Date</th>
                          <th>Return Date</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {borrowings.map(b => {
                          const isOverdue = b.status === 'borrowed' && new Date(b.due_at) < new Date();
                          return (
                            <tr key={b.id}>
                              <td style={{ fontWeight: 600 }}>{b.member?.name}</td>
                              <td>{b.book?.title}</td>
                              <td>{formatDate(b.borrowed_at)}</td>
                              <td>
                                <span style={{ color: isOverdue ? 'var(--danger)' : 'inherit', fontWeight: isOverdue ? 600 : 'normal' }}>
                                  {formatDate(b.due_at)} {isOverdue && '(Overdue)'}
                                </span>
                              </td>
                              <td>{formatDate(b.returned_at)}</td>
                              <td>
                                <span className={`badge ${b.status === 'returned' ? 'badge-success' : (isOverdue ? 'badge-danger' : 'badge-warning')}`}>
                                  {b.status === 'returned' ? 'Returned' : (isOverdue ? 'Overdue' : 'Borrowed')}
                                </span>
                              </td>
                              <td>
                                {b.status === 'borrowed' ? (
                                  <button className="btn btn-success btn-sm" onClick={() => handleReturnBook(b.id)}>
                                    Mark Returned
                                  </button>
                                ) : (
                                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Complete</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODALS */}
      {/* ========================================================================= */}

      {/* 1. BOOK MODAL (Add / Edit) */}
      {bookModalOpen && (
        <div className="modal-backdrop" onClick={() => setBookModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{selectedBook ? 'Edit Book Record' : 'Add New Book'}</h3>
              <button className="close-btn" onClick={() => setBookModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleBookSubmit}>
              {modalError && <div className="alert alert-danger" style={{ marginBottom: '1.25rem', padding: '0.75rem 1rem' }}><span>⚠</span> {modalError}</div>}
              <div className="form-group">
                <label className="form-label">Book Title *</label>
                <input 
                  type="text" 
                  className="form-input" 
                  required
                  value={bookForm.title}
                  onChange={(e) => setBookForm({...bookForm, title: e.target.value})}
                  placeholder="e.g. The Lord of the Rings"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Author *</label>
                <input 
                  type="text" 
                  className="form-input" 
                  required
                  value={bookForm.author}
                  onChange={(e) => setBookForm({...bookForm, author: e.target.value})}
                  placeholder="e.g. J.R.R. Tolkien"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Genre</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    value={bookForm.genre}
                    onChange={(e) => setBookForm({...bookForm, genre: e.target.value})}
                    placeholder="e.g. Fantasy"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">ISBN</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    value={bookForm.isbn}
                    onChange={(e) => setBookForm({...bookForm, isbn: e.target.value})}
                    placeholder="e.g. 9780547928227"
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Total Copies *</label>
                <input 
                  type="number" 
                  className="form-input" 
                  min="0"
                  required
                  value={bookForm.total_copies}
                  onChange={(e) => setBookForm({...bookForm, total_copies: e.target.value})}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setBookModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{selectedBook ? 'Save Changes' : 'Add Book'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. MEMBER MODAL (Add / Edit) */}
      {memberModalOpen && (
        <div className="modal-backdrop" onClick={() => setMemberModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{selectedMember ? 'Edit Member Details' : 'Register New Member'}</h3>
              <button className="close-btn" onClick={() => setMemberModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleMemberSubmit}>
              {modalError && <div className="alert alert-danger" style={{ marginBottom: '1.25rem', padding: '0.75rem 1rem' }}><span>⚠</span> {modalError}</div>}
              <div className="form-group">
                <label className="form-label">Full Name *</label>
                <input 
                  type="text" 
                  className="form-input" 
                  required
                  value={memberForm.name}
                  onChange={(e) => setMemberForm({...memberForm, name: e.target.value})}
                  placeholder="e.g. Jane Watson"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Email Address *</label>
                <input 
                  type="email" 
                  className="form-input" 
                  required
                  value={memberForm.email}
                  onChange={(e) => setMemberForm({...memberForm, email: e.target.value})}
                  placeholder="e.g. jane.w@gmail.com"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input 
                  type="text" 
                  className="form-input" 
                  value={memberForm.phone}
                  onChange={(e) => setMemberForm({...memberForm, phone: e.target.value})}
                  placeholder="e.g. 555-019-2834"
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setMemberModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{selectedMember ? 'Save Changes' : 'Register'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. BORROW MODAL (Lending) */}
      {borrowModalOpen && (
        <div className="modal-backdrop" onClick={() => setBorrowModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Record Book Loan</h3>
              <button className="close-btn" onClick={() => setBorrowModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleBorrowSubmit}>
              {modalError && <div className="alert alert-danger" style={{ marginBottom: '1.25rem', padding: '0.75rem 1rem' }}><span>⚠</span> {modalError}</div>}
              <div className="form-group">
                <label className="form-label">Select Book *</label>
                {books.filter(b => b.available_copies > 0).length === 0 ? (
                  <p style={{ color: 'var(--danger)', fontSize: '0.9rem' }}>No books with copies in stock currently.</p>
                ) : (
                  <select 
                    className="select-filter"
                    style={{ width: '100%', padding: '0.65rem 1rem' }}
                    value={borrowForm.book_id}
                    onChange={(e) => setBorrowForm({...borrowForm, book_id: e.target.value})}
                    required
                  >
                    <option value="" disabled>-- Choose Available Book --</option>
                    {books.filter(b => b.available_copies > 0).map(b => (
                      <option key={b.id} value={b.id}>{b.title} ({b.available_copies} left)</option>
                    ))}
                  </select>
                )}
              </div>
              <div className="form-group">
                <label className="form-label">Select Library Member *</label>
                {members.length === 0 ? (
                  <p style={{ color: 'var(--danger)', fontSize: '0.9rem' }}>No members registered yet.</p>
                ) : (
                  <select 
                    className="select-filter"
                    style={{ width: '100%', padding: '0.65rem 1rem' }}
                    value={borrowForm.member_id}
                    onChange={(e) => setBorrowForm({...borrowForm, member_id: e.target.value})}
                    required
                  >
                    <option value="" disabled>-- Choose Member --</option>
                    {members.map(m => (
                      <option key={m.id} value={m.id}>{m.name} ({m.email})</option>
                    ))}
                  </select>
                )}
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setBorrowModalOpen(false)}>Cancel</button>
                <button 
                  type="submit" 
                  className="btn btn-primary"
                  disabled={books.filter(b => b.available_copies > 0).length === 0 || members.length === 0}
                >
                  Confirm Loan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. MEMBER HISTORY MODAL */}
      {historyModalOpen && historyMember && (
        <div className="modal-backdrop" onClick={() => setHistoryModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '650px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">History: {historyMember.name}</h3>
              <button className="close-btn" onClick={() => setHistoryModalOpen(false)}>&times;</button>
            </div>
            
            <div style={{ maxHeight: '350px', overflowY: 'auto', marginBottom: '1.5rem' }}>
              {memberHistory.length === 0 ? (
                <p className="empty-state">No loans recorded for this member.</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Book</th>
                      <th>Borrowed</th>
                      <th>Returned</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberHistory.map(h => (
                      <tr key={h.id}>
                        <td style={{ fontWeight: 600 }}>{h.book?.title}</td>
                        <td>{formatDate(h.borrowed_at)}</td>
                        <td>{formatDate(h.returned_at)}</td>
                        <td>
                          <span className={`badge ${h.status === 'returned' ? 'badge-success' : 'badge-danger'}`}>
                            {h.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => setHistoryModalOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;
