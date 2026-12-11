# Invoice Detective AI — Production-Grade Backend

Enhanced modular backend architecture for Invoice Detective AI with production-ready features.

## Architecture Overview

```
backend/
├── app/
│   ├── api/              # API layer
│   │   └── v1/           # API version 1
│   │       ├── endpoints/# Route handlers
│   │       └── dependencies/
│   ├── core/             # Core application logic
│   │   ├── config.py     # Configuration management
│   │   ├── exceptions.py # Custom exceptions
│   │   ├── dependencies.py # Dependency injection
│   │   └── responses.py  # Standardized responses
│   ├── database/         # Database layer
│   │   └── config.py     # Database configuration
│   ├── models/           # SQLAlchemy models
│   │   ├── base.py       # Base models
│   │   ├── user.py       # User models
│   │   ├── workspace.py  # Workspace models
│   │   ├── invoice.py    # Invoice models
│   │   ├── audit.py      # Audit models
│   │   ├── purchase_order.py # Purchase order models
│   │   └── __init__.py   # Model exports
│   ├── schemas/          # Pydantic schemas (TODO)
│   ├── services/         # Business logic (TODO)
│   ├── repositories/     # Data access layer (TODO)
│   ├── workers/          # Background tasks (TODO)
│   ├── utils/            # Utilities (TODO)
│   ├── security.py       # Enhanced security
│   └── main.py           # Application entry point
├── tests/                # Test suite (TODO)
├── requirements.txt      # Production dependencies
├── requirements-minimal.txt # Minimal dependencies
├── migrate_existing.py   # Data migration script
└── README.md            # This file
```

## Key Features

### 1. Modular Architecture
- Clean separation of concerns
- Scalable and maintainable structure
- Easy to test and extend

### 2. Enhanced Configuration
- Environment-based configuration with Pydantic Settings
- Centralized settings management
- Type-safe configuration validation

### 3. Improved Database Layer
- Connection pooling
- Safe SQLite upgrades
- Index optimization
- Transaction management

### 4. Security Enhancements
- Enhanced authentication with session management
- Role-based authorization
- Secure password hashing (scrypt)
- Session revocation

### 5. API Improvements
- Standardized error responses
- Request/response logging
- Health check endpoints
- API versioning support

### 6. Production-Ready Features
- Structured logging
- Error tracking
- Middleware for CORS, compression, logging
- Graceful shutdown

## Getting Started

### 1. Installation

```bash
# Create virtual environment
python -m venv .venv

# Activate virtual environment (Windows)
.venv\Scripts\activate

# Install dependencies
pip install -r requirements-minimal.txt
```

### 2. Configuration

Copy the example environment file and configure your settings:

```bash
cp ../.env.example .env
# Edit .env with your settings
```

### 3. Database Migration

Migrate existing data to the new structure:

```bash
python migrate_existing.py --original ../invoice_detective.db --new ./invoice_detective_new.db
```

### 4. Running the Application

```bash
# Development mode with auto-reload
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Production mode
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

### 5. Testing

```bash
# Run tests
pytest tests/ -v

# Run with coverage
pytest tests/ --cov=app --cov-report=html
```

## API Documentation

Once running, access:
- Swagger UI: http://127.0.0.1:8000/docs
- ReDoc: http://127.0.0.1:8000/redoc
- Health check: http://127.0.0.1:8000/health
- API Info: http://127.0.0.1:8000/info

## Development

### Code Style

```bash
# Format code
black app/

# Sort imports
isort app/

# Lint code
flake8 app/

# Type checking
mypy app/
```

### Adding New Features

1. **Models**: Add to `app/models/` with proper relationships
2. **Schemas**: Add to `app/schemas/` for request/response validation
3. **Services**: Add business logic to `app/services/`
4. **Endpoints**: Add routes to `app/api/v1/endpoints/`
5. **Tests**: Add corresponding tests in `tests/`

## Production Deployment

### Environment Variables

Required production variables:
```env
APP_ENV=production
APP_SECRET_KEY=your-secure-random-key
DATABASE_URL=postgresql://user:pass@localhost/invoice_detective
CORS_ORIGINS=https://your-domain.com
DEBUG=false
```

### Database

For production, use PostgreSQL:

```bash
# Install PostgreSQL dependencies
pip install psycopg2-binary alembic

# Initialize migrations
alembic init migrations

# Create initial migration
alembic revision --autogenerate -m "Initial migration"

# Apply migrations
alembic upgrade head
```

### Monitoring

1. **Logging**: Structured logs with rotation
2. **Metrics**: Prometheus metrics endpoint
3. **Health Checks**: Ready/live endpoints for load balancers
4. **Error Tracking**: Sentry integration

### Scaling

1. **Database**: Connection pooling, read replicas
2. **Application**: Multiple worker processes
3. **Caching**: Redis for frequent queries
4. **Background Jobs**: Celery for async processing

## Migration from Old Structure

The migration script `migrate_existing.py` handles:

1. Backup of original database
2. Verification of existing data
3. Table-by-table migration
4. Data integrity verification

Run migration with:
```bash
python migrate_existing.py --help
```

## Security Considerations

1. **Authentication**: Session-based with secure tokens
2. **Authorization**: Role-based access control
3. **Input Validation**: Pydantic schemas for all endpoints
4. **File Uploads**: Size limits, type validation, virus scanning
5. **Database**: Parameterized queries, connection security
6. **Secrets**: Environment variables, never in code

## Performance Optimization

1. **Database**: Proper indexing, query optimization
2. **Caching**: Frequent queries, computed values
3. **Compression**: Gzip middleware for API responses
4. **CDN**: Static file serving
5. **Background Processing**: Long-running tasks moved to workers

## Contributing

1. Follow the modular architecture
2. Write tests for new features
3. Update documentation
4. Use type hints
5. Follow PEP 8 style guide

## License

Proprietary — Invoice Detective AI