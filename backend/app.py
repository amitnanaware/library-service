import os
import time
from flask import Flask, jsonify
from flask_cors import CORS
from models import db
from routes import api_bp
from sqlalchemy.exc import OperationalError

def create_app():
    app = Flask(__name__)
    
    # Load configuration
    database_url = os.environ.get('DATABASE_URL')
    if not database_url:
        database_url = 'postgresql://postgres:postgres@localhost:5432/library'
        
    app.config['SQLALCHEMY_DATABASE_URI'] = database_url
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    
    # Enable CORS for frontend requests
    CORS(app, resources={r"/api/*": {"origins": "*"}})
    
    # Initialize DB
    db.init_app(app)
    
    # Register API blueprint
    app.register_blueprint(api_bp, url_prefix='/api')
    
    @app.route('/health', methods=['GET'])
    def health_check():
        return jsonify({'status': 'healthy', 'timestamp': time.time()}), 200
        
    # Global error handlers
    @app.errorhandler(404)
    def not_found(error):
        return jsonify({'error': 'Resource not found'}), 404

    @app.errorhandler(500)
    def internal_error(error):
        db.session.rollback()
        return jsonify({'error': 'Internal server error'}), 500
        
    # Create tables with retry logic (essential for Docker Compose startup order)
    with app.app_context():
        retries = 15
        while retries > 0:
            try:
                db.create_all()
                print("Database tables created successfully.")
                break
            except OperationalError as e:
                retries -= 1
                print(f"Database not ready yet ({e}). Retrying in 2 seconds... ({retries} retries left)")
                time.sleep(2)
        if retries == 0:
            print("CRITICAL: Could not connect to the database after several retries.")
            
    return app

if __name__ == '__main__':
    app = create_app()
    port = int(os.environ.get('PORT', 5001))
    app.run(host='0.0.0.0', port=port, debug=True)
