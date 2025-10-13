import os
import json
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import psycopg2
from psycopg2.extras import RealDictCursor, Json
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from urllib.parse import urlparse

load_dotenv()

app = FastAPI(title="UNC Course API")

# Add CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Change to your frontend URL in production
    allow_methods=["*"],
    allow_headers=["*"],
)

# Database connection helper
def get_db_connection():
    database_url = os.getenv('DATABASE_URL')
    url = urlparse(database_url)
    print(f"Connecting to database at {url.hostname}:{url.port}/{url.path[1:]} as user {url.username}")
    conn_params = {
        "host": url.hostname,
        "port": url.port,
        "database": url.path[1:],
        "user": url.username,
        "password": url.password,
        "sslmode": "require",
        "gssencmode": "disable"
    }
    
    return psycopg2.connect(**conn_params)

# Pydantic models
class Course(BaseModel):
    course_id: str
    name: str
    credits: Optional[str]
    description: Optional[str]
    department_code: str
    requisites: Optional[List[Dict[str, Any]]] = []

class CourseCreate(BaseModel):
    department: str
    course_number: str
    name: str
    description: str
    credits: str
    grading_status: str = "Letter Grade"
    gen_ed_fulfillments: List[str] = []
    requisites: Optional[List[Dict[str, Any]]] = None  # New requisite rules structure
    same_as_course_id: Optional[str] = None  # For courses that are identical to another course
    repeat_credit_limit: Optional[int] = None  # Number of times course can be repeated for credit

class CourseUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    credits: Optional[str] = None
    grading_status: Optional[str] = None
    gen_ed_fulfillments: Optional[List[str]] = None
    requisites: Optional[List[Dict[str, Any]]] = None  # New requisite rules structure
    same_as_course_id: Optional[str] = None  # For courses that are identical to another course
    repeat_credit_limit: Optional[int] = None  # Number of times course can be repeated for credit
    is_active: Optional[bool] = None

class PrerequisiteGroup(BaseModel):
    group: int
    courses: List[dict]
    is_corequisite: bool

class Program(BaseModel):
    program_id: str
    name: str
    program_type: str
    degree_type: Optional[str]
    total_hours: Optional[int]
    url: Optional[str]

class ProgramCreate(BaseModel):
    program_name: str
    program_type: str = Field(..., pattern="^(Major|Minor)$")
    degree_type: Optional[str] = Field(None, pattern=r"^(B\.A\.|B\.S\.)$")
    description: str
    total_credits_required: int
    requirements: List[Dict[str, Any]] = []

class ProgramUpdate(BaseModel):
    program_name: Optional[str] = None
    program_type: Optional[str] = None
    degree_type: Optional[str] = None
    description: Optional[str] = None
    total_credits_required: Optional[int] = None
    requirements: Optional[List[Dict[str, Any]]] = None
    is_active: Optional[bool] = None

class DepartmentCreate(BaseModel):
    code: str = Field(..., max_length=10)
    name: str
    description: Optional[str] = None

class ProgramRequirement(BaseModel):
    id: int
    requirement_type: str
    category_name: Optional[str]
    min_credits: Optional[int]
    min_courses: Optional[int]
    selection_notes: Optional[str]
    level_requirement: Optional[str]
    other_restrictions: Optional[str]
    courses: Optional[List[dict]]

class PrerequisiteCheckRequest(BaseModel):
    course_id: str
    completed_courses: List[str]

class PrerequisiteCheckResponse(BaseModel):
    course_id: str
    can_take: bool
    missing_prerequisites: List[str]
    warnings: List[str]

# Activity Tracking Models
class AdminActivity(BaseModel):
    id: int
    action_type: str
    resource_type: str
    resource_id: str
    resource_name: str
    description: str
    user_name: str
    user_id: str
    details: Optional[Dict[str, Any]] = None
    previous_values: Optional[Dict[str, Any]] = None
    new_values: Optional[Dict[str, Any]] = None
    created_at: str

class ActivityFilters(BaseModel):
    resource_type: Optional[str] = None
    action_type: Optional[str] = None
    user_id: Optional[str] = None
    days_back: Optional[int] = 30
    limit: Optional[int] = 50
    offset: Optional[int] = 0

class ActivityStats(BaseModel):
    total_activities: int
    courses_created: int
    courses_updated: int
    programs_created: int
    programs_updated: int
    courses_activated: int
    courses_deactivated: int
    programs_activated: int
    programs_deactivated: int

# Gen Ed Category Models
class GenEdCategoryCreate(BaseModel):
    category_code: str
    category_name: str
    description: Optional[str] = None
    category_group: str
    is_active: bool = True

class GenEdCategoryUpdate(BaseModel):
    category_code: Optional[str] = None
    category_name: Optional[str] = None
    description: Optional[str] = None
    category_group: Optional[str] = None
    is_active: Optional[bool] = None

class GenEdCategory(BaseModel):
    id: int
    category_code: str
    category_name: str
    description: Optional[str]
    category_group: str
    is_active: bool
    created_at: str
    updated_at: Optional[str]

# Activity logging helper function
def log_activity(
    action_type: str,
    resource_type: str,
    resource_id: str,
    resource_name: str,
    description: str,
    user_name: str = "Admin User",
    user_id: str = "admin",
    details: Optional[Dict[str, Any]] = None,
    previous_values: Optional[Dict[str, Any]] = None,
    new_values: Optional[Dict[str, Any]] = None,
    conn=None,
    cur=None
):
    """Helper function to log admin activities"""
    try:
        import json
        from datetime import datetime, date

        def json_serial(obj):
            """JSON serializer for objects not serializable by default json code"""
            if isinstance(obj, (datetime, date)):
                return obj.isoformat()
            raise TypeError(f"Type {type(obj)} not serializable")

        # Use provided connection/cursor or create new ones
        if conn is not None and cur is not None:
            # Use existing transaction
            details_json = json.dumps(details, default=json_serial) if details else None
            previous_values_json = json.dumps(previous_values, default=json_serial) if previous_values else None
            new_values_json = json.dumps(new_values, default=json_serial) if new_values else None

            cur.execute("""
                SELECT log_admin_activity(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                action_type, resource_type, resource_id, resource_name,
                description, user_name, user_id,
                details_json, previous_values_json, new_values_json
            ))
            # Don't commit here - let the calling function handle the transaction
        else:
            # Create new connection (backward compatibility)
            with get_db_connection() as new_conn:
                with new_conn.cursor() as new_cur:
                    # Convert dictionaries to JSON strings
                    details_json = json.dumps(details, default=json_serial) if details else None
                    previous_values_json = json.dumps(previous_values, default=json_serial) if previous_values else None
                    new_values_json = json.dumps(new_values, default=json_serial) if new_values else None

                    new_cur.execute("""
                        SELECT log_admin_activity(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        action_type, resource_type, resource_id, resource_name,
                        description, user_name, user_id,
                        details_json, previous_values_json, new_values_json
                    ))
                    new_conn.commit()
    except Exception as e:
        # Don't let activity logging failures break the main operation
        print(f"Failed to log activity: {e}")
        print(f"Activity details: action_type={action_type}, resource_type={resource_type}, resource_id={resource_id}")
        import traceback
        traceback.print_exc()

# API Endpoints
## Course Endpoints
@app.get("/")
def read_root():
    return {"message": "UNC Course API", "version": "1.0"}

@app.get("/api/courses/search")
def search_courses(q: str = "", limit: int = 20, gen_ed: Optional[str] = None):
    # Allow empty query if gen_ed filter is provided
    if not q or len(q.strip()) < 1:
        if not gen_ed:
            return []

    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Build base query with optional gen ed filtering
            base_joins = """
                FROM courses c
                JOIN departments d ON c.department_id = d.id
            """

            gen_ed_join = ""
            gen_ed_where = ""
            params = []

            if gen_ed:
                gen_ed_join = """
                    JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                    JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                """
                gen_ed_where = " AND gec.category_code = %s"
                params.append(gen_ed)

            # Handle queries with and without search terms
            if q and len(q.strip()) > 0:
                # Use the full-text search that we know works
                query = f"""
                    SELECT DISTINCT c.*, d.code as department_code,
                           ts_rank(c.search_vector, plainto_tsquery('english', %s)) as rank_score
                    {base_joins}
                    {gen_ed_join}
                    WHERE c.search_vector @@ plainto_tsquery('english', %s){gen_ed_where}
                    ORDER BY rank_score DESC
                    LIMIT %s
                """

                cur.execute(query, (q, q, *params, limit))
                results = cur.fetchall()

                # If no results with full-text, try simple ILIKE as fallback
                if not results:
                    search_pattern = f"%{q}%"
                    fallback_query = f"""
                        SELECT DISTINCT c.*, d.code as department_code
                        {base_joins}
                        {gen_ed_join}
                        WHERE
                            (c.course_id ILIKE %s OR
                             c.name ILIKE %s OR
                             d.code ILIKE %s){gen_ed_where}
                        ORDER BY c.course_id
                        LIMIT %s
                    """

                    cur.execute(fallback_query, (search_pattern, search_pattern, search_pattern, *params, limit))
                    results = cur.fetchall()
            else:
                # Empty query with gen_ed filter - show all courses for that gen ed
                query = f"""
                    SELECT DISTINCT c.*, d.code as department_code
                    {base_joins}
                    {gen_ed_join}
                    WHERE 1=1{gen_ed_where}
                    ORDER BY c.course_id
                    LIMIT %s
                """

                cur.execute(query, (*params, limit))
                results = cur.fetchall()

            return results if results else []

@app.get("/api/courses/by-gen-ed")
def get_courses_by_gen_ed(gen_ed: str, limit: int = 50):
    """Get courses filtered by gen ed fulfillments"""
    if not gen_ed:
        return []

    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Handle multiple gen ed filters (comma-separated)
            gen_ed_codes = [code.strip() for code in gen_ed.split(',') if code.strip()]

            if len(gen_ed_codes) == 1:
                # Single gen ed filter
                query = """
                    SELECT DISTINCT c.*, d.code as department_code,
                           COALESCE(
                               ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                               ARRAY[]::text[]
                           ) as gen_ed_fulfillments
                    FROM courses c
                    JOIN departments d ON c.department_id = d.id
                    JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                    JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                    WHERE gec.category_code = %s
                    GROUP BY c.id, d.code
                    ORDER BY c.course_id
                    LIMIT %s
                """
                cur.execute(query, (gen_ed_codes[0], limit))
            else:
                # Multiple gen ed filters - return courses that fulfill ANY of the specified gen eds
                placeholders = ','.join(['%s'] * len(gen_ed_codes))
                query = f"""
                    SELECT DISTINCT c.*, d.code as department_code,
                           COALESCE(
                               ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                               ARRAY[]::text[]
                           ) as gen_ed_fulfillments
                    FROM courses c
                    JOIN departments d ON c.department_id = d.id
                    JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                    JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                    WHERE gec.category_code IN ({placeholders})
                    GROUP BY c.id, d.code
                    ORDER BY c.course_id
                    LIMIT %s
                """
                cur.execute(query, (*gen_ed_codes, limit))

            results = cur.fetchall()
            return results if results else []

@app.get("/api/courses/{course_id}")
def get_course(course_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT c.*, d.code as department_code,
                       same_as.course_id as same_as_course_id,
                       COALESCE(
                           ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                           ARRAY[]::text[]
                       ) as gen_ed_fulfillments
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                LEFT JOIN courses same_as ON c.same_as_course_id = same_as.id
                LEFT JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                LEFT JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                WHERE c.course_id = %s
                GROUP BY c.id, d.code, same_as.course_id
            """, (course_id,))

            course = cur.fetchone()
            if not course:
                raise HTTPException(status_code=404, detail="Course not found")

            # Process JSONB requisites data
            if course.get('requisites'):
                if isinstance(course['requisites'], dict):
                    course['requisites'] = course['requisites'].get('rules', [])
                else:
                    course['requisites'] = []
            else:
                course['requisites'] = []

            return course

@app.get("/api/courses/{course_id}/prerequisites")
def get_prerequisites(course_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get course ID
            cur.execute("SELECT id FROM courses WHERE course_id = %s", (course_id,))
            course = cur.fetchone()
            if not course:
                raise HTTPException(status_code=404, detail="Course not found")
            
            # Get prerequisites
            cur.execute("""
                SELECT 
                    p.prereq_group,
                    p.is_corequisite,
                    json_agg(
                        json_build_object(
                            'course_id', pc.course_id,
                            'name', pc.name
                        )
                    ) as courses
                FROM prerequisites p
                JOIN courses pc ON p.prereq_course_id = pc.id
                WHERE p.course_id = %s
                GROUP BY p.prereq_group, p.is_corequisite
                ORDER BY p.prereq_group
            """, (course['id'],))
            
            groups = cur.fetchall()
            
            return {
                "course_id": course_id,
                "prerequisite_groups": [g for g in groups if not g['is_corequisite']],
                "corequisite_groups": [g for g in groups if g['is_corequisite']]
            }

@app.get("/api/departments")
def get_departments():
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT d.*, COUNT(c.id) as course_count
                FROM departments d
                LEFT JOIN courses c ON d.id = c.department_id
                GROUP BY d.id
                ORDER BY d.code
            """)
            
            return cur.fetchall()

@app.get("/api/departments/{dept_code}/courses")
def get_department_courses(
    dept_code: str,
    level: Optional[int] = None,
    credits: Optional[float] = None,
    grading_status: Optional[str] = None,
    gen_ed: Optional[str] = None,
    limit: int = 100
):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Build query with optional filters
            query = """
                SELECT DISTINCT c.*, d.code as department_code,
                       COALESCE(
                           ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                           ARRAY[]::text[]
                       ) as gen_ed_fulfillments
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                LEFT JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                LEFT JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                WHERE d.code = %s
            """
            params = [dept_code.upper()]

            # Add optional filters
            if level is not None:
                # Extract first digit of course_number to match level
                query += " AND SUBSTRING(c.course_number FROM 1 FOR 1) = %s"
                params.append(str(level))

            if credits is not None:
                query += " AND c.credits::float = %s"
                params.append(credits)

            if grading_status:
                query += " AND c.grading_status = %s"
                params.append(grading_status)

            # Gen ed filter requires at least one match
            if gen_ed:
                gen_ed_codes = [code.strip() for code in gen_ed.split(',') if code.strip()]
                if gen_ed_codes:
                    placeholders = ','.join(['%s'] * len(gen_ed_codes))
                    query += f" AND EXISTS (SELECT 1 FROM course_gen_ed_fulfillments cgef2 JOIN gen_ed_categories gec2 ON cgef2.gen_ed_category_id = gec2.id WHERE cgef2.course_id = c.id AND gec2.category_code IN ({placeholders}))"
                    params.extend(gen_ed_codes)

            query += " GROUP BY c.id, d.code ORDER BY c.course_number LIMIT %s"
            params.append(limit)

            cur.execute(query, params)
            courses = cur.fetchall()

            if not courses:
                raise HTTPException(status_code=404, detail=f"No courses found for department {dept_code}")

            return courses

## Program Endpoints
@app.get("/api/programs")
def get_programs(program_type: Optional[str] = None):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = """
                SELECT * FROM programs
                WHERE 1=1
            """
            params = []
            
            if program_type:
                query += " AND program_type = %s"
                params.append(program_type)
            
            query += " ORDER BY name"
            
            cur.execute(query, params)
            return cur.fetchall()

@app.get("/api/programs/{program_id}")
def get_program(program_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get program details
            cur.execute("""
                SELECT * FROM programs WHERE program_id = %s
            """, (program_id,))
            
            program = cur.fetchone()
            if not program:
                raise HTTPException(status_code=404, detail="Program not found")
            
            return program

@app.get("/api/programs/{program_id}/requirements")
def get_program_requirements(program_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get program ID
            cur.execute("SELECT id FROM programs WHERE program_id = %s", (program_id,))
            program = cur.fetchone()
            if not program:
                raise HTTPException(status_code=404, detail="Program not found")
            
            # Get requirements with courses
            cur.execute("""
                SELECT 
                    pr.*,
                    COALESCE(
                        json_agg(
                            json_build_object(
                                'course_id', c.course_id,
                                'name', c.name,
                                'credits', c.credits,
                                'is_required', prc.is_required
                            ) ORDER BY c.course_id
                        ) FILTER (WHERE c.id IS NOT NULL),
                        '[]'::json
                    ) as courses
                FROM program_requirements pr
                LEFT JOIN program_requirement_courses prc ON pr.id = prc.requirement_id
                LEFT JOIN courses c ON prc.course_id = c.id
                WHERE pr.program_id = %s
                GROUP BY pr.id
                ORDER BY pr.display_order, pr.requirement_type
            """, (program['id'],))
            
            requirements = cur.fetchall()
            
            # Group by requirement type
            grouped = {}
            for req in requirements:
                req_type = req['requirement_type']
                if req_type not in grouped:
                    grouped[req_type] = []
                grouped[req_type].append(req)
            
            return {
                "program_id": program_id,
                "requirements_by_type": grouped,
                "all_requirements": requirements
            }

## Planning Endpoints
@app.post("/api/planner/check-prerequisites", response_model=PrerequisiteCheckResponse)
def check_prerequisites(request: PrerequisiteCheckRequest):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get course ID from database
            cur.execute("SELECT id FROM courses WHERE course_id = %s", (request.course_id,))
            course = cur.fetchone()
            
            if not course:
                raise HTTPException(status_code=404, detail="Course not found")
            
            # Get prerequisites for the course
            cur.execute("""
                SELECT 
                    p.prereq_group,
                    array_agg(pc.course_id) as required_courses
                FROM prerequisites p
                JOIN courses pc ON p.prereq_course_id = pc.id
                WHERE p.course_id = %s AND NOT p.is_corequisite
                GROUP BY p.prereq_group
                ORDER BY p.prereq_group
            """, (course['id'],))
            
            prereq_groups = cur.fetchall()
            
            # Check if prerequisites are met
            can_take = True
            missing_prerequisites = []
            warnings = []
            
            # For each AND group
            for group in prereq_groups:
                # Check if at least one course in the OR group is completed
                group_satisfied = False
                for req_course in group['required_courses']:
                    if req_course in request.completed_courses:
                        group_satisfied = True
                        break
                
                if not group_satisfied:
                    can_take = False
                    missing_prerequisites.extend(group['required_courses'])
            
            # Remove duplicates from missing prerequisites
            missing_prerequisites = list(set(missing_prerequisites))
            
            # Add warnings for edge cases
            if not prereq_groups:
                warnings.append("No prerequisites found for this course")
            
            return PrerequisiteCheckResponse(
                course_id=request.course_id,
                can_take=can_take,
                missing_prerequisites=missing_prerequisites,
                warnings=warnings
            )

@app.post("/api/planner/validate-semester")
def validate_semester(semester_courses: List[str], completed_courses: List[str]):
    """Validate all courses in a semester for prerequisites and corequisites"""
    validation_results = []
    
    for course_id in semester_courses:
        # Check prerequisites (excluding courses in the same semester)
        prereq_check = check_prerequisites(
            PrerequisiteCheckRequest(
                course_id=course_id,
                completed_courses=completed_courses
            )
        )
        
        validation_results.append({
            "course_id": course_id,
            "valid": prereq_check.can_take,
            "issues": prereq_check.missing_prerequisites,
            "warnings": prereq_check.warnings
        })
    
    return {
        "semester_valid": all(r["valid"] for r in validation_results),
        "course_validations": validation_results
    }

## Admin CRUD Endpoints

# Department Management
@app.post("/api/admin/departments")
def create_department(department: DepartmentCreate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            try:
                cur.execute("""
                    INSERT INTO departments (code, name, description)
                    VALUES (%s, %s, %s)
                    RETURNING *
                """, (department.code.upper(), department.name, department.description))

                new_dept = cur.fetchone()
                conn.commit()
                return new_dept
            except psycopg2.IntegrityError:
                raise HTTPException(status_code=400, detail="Department code already exists")

@app.get("/api/admin/departments")
def get_all_departments():
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT d.*, COUNT(c.id) as course_count
                FROM departments d
                LEFT JOIN courses c ON d.id = c.department_id AND c.is_active = TRUE
                GROUP BY d.id, d.code, d.name, d.description
                ORDER BY d.code
            """)
            return cur.fetchall()

@app.get("/api/admin/departments/{dept_id}")
def get_department(dept_id: int):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT d.*, COUNT(c.id) as course_count
                FROM departments d
                LEFT JOIN courses c ON d.id = c.department_id AND c.is_active = TRUE
                WHERE d.id = %s
                GROUP BY d.id, d.code, d.name, d.description
            """, (dept_id,))
            department = cur.fetchone()
            if not department:
                raise HTTPException(status_code=404, detail="Department not found")
            return department

@app.put("/api/admin/departments/{dept_id}")
def update_department(dept_id: int, department: DepartmentCreate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Check if department exists
            cur.execute("SELECT id, code FROM departments WHERE id = %s", (dept_id,))
            existing_dept = cur.fetchone()
            if not existing_dept:
                raise HTTPException(status_code=404, detail="Department not found")

            try:
                cur.execute("""
                    UPDATE departments
                    SET code = %s, name = %s, description = %s, updated_at = NOW()
                    WHERE id = %s
                    RETURNING *
                """, (department.code.upper(), department.name, department.description, dept_id))

                updated_dept = cur.fetchone()
                conn.commit()

                # Log activity
                log_activity(
                    action_type='update',
                    resource_type='department',
                    resource_id=str(dept_id),
                    resource_name=updated_dept['code'],
                    description=f"Updated department {updated_dept['code']}",
                    details={
                        "old_code": existing_dept['code'],
                        "new_code": updated_dept['code'],
                        "name": updated_dept['name']
                    }
                )

                return updated_dept
            except Exception as e:
                conn.rollback()
                if "unique constraint" in str(e).lower():
                    raise HTTPException(status_code=400, detail="Department code already exists")
                raise HTTPException(status_code=400, detail=str(e))

@app.delete("/api/admin/departments/{dept_id}")
def delete_department(dept_id: int):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Check if department exists and get info for logging
            cur.execute("SELECT * FROM departments WHERE id = %s", (dept_id,))
            department = cur.fetchone()
            if not department:
                raise HTTPException(status_code=404, detail="Department not found")

            # Check if department has courses
            cur.execute("SELECT COUNT(*) as count FROM courses WHERE department_id = %s", (dept_id,))
            course_count = cur.fetchone()['count']
            if course_count > 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cannot delete department with {course_count} courses. Delete or reassign courses first."
                )

            try:
                cur.execute("DELETE FROM departments WHERE id = %s", (dept_id,))
                conn.commit()

                # Log activity
                log_activity(
                    action_type='delete',
                    resource_type='department',
                    resource_id=str(dept_id),
                    resource_name=department['code'],
                    description=f"Deleted department {department['code']}",
                    details={
                        "code": department['code'],
                        "name": department['name']
                    }
                )

                return {"message": f"Department {department['code']} deleted successfully"}
            except Exception as e:
                conn.rollback()
                raise HTTPException(status_code=400, detail=str(e))

# Course Management
@app.post("/api/admin/courses")
def create_course(course: CourseCreate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            try:
                # Get or create department
                cur.execute("SELECT id FROM departments WHERE code = %s", (course.department.upper(),))
                dept = cur.fetchone()

                if not dept:
                    cur.execute("""
                        INSERT INTO departments (code, name)
                        VALUES (%s, %s)
                        RETURNING id
                    """, (course.department.upper(), course.department.upper()))
                    dept = cur.fetchone()

                # Generate course_id
                course_id = f"{course.department.upper()} {course.course_number}"

                # Create course with requisites stored as JSON
                requisites_json = None
                if course.requisites:
                    import json
                    requisites_json = json.dumps({"rules": course.requisites})

                # Handle same_as_course_id - convert course_id string to database ID
                same_as_id = None
                if course.same_as_course_id:
                    cur.execute("SELECT id FROM courses WHERE course_id = %s", (course.same_as_course_id,))
                    same_as_course = cur.fetchone()
                    if same_as_course:
                        same_as_id = same_as_course['id']

                cur.execute("""
                    INSERT INTO courses (department_id, course_number, course_id, name, description, credits, grading_status, requisites, same_as_course_id, repeat_credit_limit)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING *
                """, (
                    dept['id'],
                    course.course_number,
                    course_id,
                    course.name,
                    course.description,
                    course.credits,
                    course.grading_status,
                    requisites_json,
                    same_as_id,
                    course.repeat_credit_limit
                ))

                new_course = cur.fetchone()

                # Handle gen ed fulfillments if provided
                if course.gen_ed_fulfillments:
                    # First, get or create gen ed categories
                    for gen_ed_code in course.gen_ed_fulfillments:
                        # Check if gen ed category exists
                        cur.execute("SELECT id FROM gen_ed_categories WHERE category_code = %s", (gen_ed_code,))
                        gen_ed_cat = cur.fetchone()

                        if not gen_ed_cat:
                            # Create gen ed category if it doesn't exist
                            cur.execute("""
                                INSERT INTO gen_ed_categories (category_code, category_name)
                                VALUES (%s, %s)
                                RETURNING id
                            """, (gen_ed_code, gen_ed_code))
                            gen_ed_cat = cur.fetchone()

                        # Insert course gen ed fulfillment
                        cur.execute("""
                            INSERT INTO course_gen_ed_fulfillments (course_id, gen_ed_category_id)
                            VALUES (%s, %s)
                            ON CONFLICT (course_id, gen_ed_category_id) DO NOTHING
                        """, (new_course['id'], gen_ed_cat['id']))

                # Process JSONB requisites data for the returned course
                if new_course and new_course.get('requisites'):
                    if isinstance(new_course['requisites'], dict):
                        new_course['requisites'] = new_course['requisites'].get('rules', [])
                    else:
                        new_course['requisites'] = []
                else:
                    new_course['requisites'] = []

                # Log the activity
                log_activity(
                    action_type='create',
                    resource_type='course',
                    resource_id=course_id,
                    resource_name=f"{course_id} \"{course.name}\"",
                    description=f"Created new course {course.department} {course.course_number}",
                    details={
                        "department": course.department,
                        "course_number": course.course_number,
                        "credits": course.credits,
                        "grading_status": course.grading_status,
                        "gen_ed_fulfillments": course.gen_ed_fulfillments
                    },
                    new_values={
                        "name": course.name,
                        "description": course.description,
                        "credits": course.credits,
                        "grading_status": course.grading_status,
                        "gen_ed_fulfillments": course.gen_ed_fulfillments
                    }
                )

                conn.commit()
                return new_course

            except Exception as e:
                conn.rollback()
                error_message = str(e)

                # Check for duplicate course error
                if "duplicate key value violates unique constraint" in error_message or "UNIQUE constraint failed" in error_message:
                    course_id = f"{course.department.upper()} {course.course_number}"
                    raise HTTPException(
                        status_code=409,
                        detail=f"Course {course_id} already exists. Please choose a different course number or edit the existing course."
                    )

                # Check for other constraint violations
                if "violates" in error_message and "constraint" in error_message:
                    raise HTTPException(
                        status_code=400,
                        detail="Invalid course data. Please check your input and try again."
                    )

                # Generic database error
                raise HTTPException(
                    status_code=500,
                    detail="Failed to create course. Please try again."
                )

@app.get("/api/admin/courses")
def get_all_courses(
    department: Optional[str] = None,
    is_active: Optional[bool] = None,
    limit: Optional[int] = None,
    offset: int = 0
):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = """
                SELECT c.*, d.code as department_code,
                       same_as.course_id as same_as_course_id,
                       COALESCE(
                           ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                           ARRAY[]::text[]
                       ) as gen_ed_fulfillments
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                LEFT JOIN courses same_as ON c.same_as_course_id = same_as.id
                LEFT JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                LEFT JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                WHERE 1=1
            """
            params = []

            if department:
                query += " AND d.code = %s"
                params.append(department.upper())

            if is_active is not None:
                query += " AND c.is_active = %s"
                params.append(is_active)

            query += """ GROUP BY c.id, d.code, same_as.course_id
                        ORDER BY d.code, c.course_number"""

            if limit is not None:
                query += " LIMIT %s"
                params.append(limit)

            if offset > 0:
                query += " OFFSET %s"
                params.append(offset)

            cur.execute(query, params)
            courses = cur.fetchall()

            # Process JSONB requisites data for each course
            for course in courses:
                if course['requisites']:
                    if isinstance(course['requisites'], dict):
                        course['requisites'] = course['requisites'].get('rules', [])
                    else:
                        course['requisites'] = []
                else:
                    course['requisites'] = []

            return courses

@app.get("/api/admin/courses/{course_id}")
def get_course_for_admin(course_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT c.*, d.code as department_code,
                       same_as.course_id as same_as_course_id,
                       COALESCE(
                           ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                           ARRAY[]::text[]
                       ) as gen_ed_fulfillments
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                LEFT JOIN courses same_as ON c.same_as_course_id = same_as.id
                LEFT JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                LEFT JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                WHERE c.course_id = %s
                GROUP BY c.id, d.code, same_as.course_id
            """, (course_id,))

            course = cur.fetchone()
            if not course:
                raise HTTPException(status_code=404, detail="Course not found")

            # Process JSONB requisites data
            if course.get('requisites'):
                if isinstance(course['requisites'], dict):
                    course['requisites'] = course['requisites'].get('rules', [])
                else:
                    course['requisites'] = []
            else:
                course['requisites'] = []

            return course

@app.put("/api/admin/courses/{course_id}")
def update_course(course_id: str, course_update: CourseUpdate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get original course data for activity logging
            cur.execute("""
                SELECT c.*, d.code as department_code
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                WHERE c.course_id = %s
            """, (course_id,))
            original_course = cur.fetchone()
            if not original_course:
                raise HTTPException(status_code=404, detail="Course not found")

            # Build dynamic update query
            update_fields = []
            params = []
            course_data = course_update.model_dump(exclude_unset=True)

            # Pre-compute change detection before any database updates
            changes = []
            if course_data:
                for field, new_value in course_data.items():
                    # Handle special fields that need custom comparison
                    if field == 'requisites':
                        # Compare requisites by parsing the original JSON
                        import json
                        try:
                            original_requisites = []
                            if original_course.get('requisites'):
                                if isinstance(original_course['requisites'], dict):
                                    original_requisites = original_course['requisites'].get('rules', [])
                                else:
                                    # Fallback to old text column if JSONB not available yet
                                    original_requisites = []

                            # Compare the actual requisite rules
                            if original_requisites != new_value:
                                changes.append(field)
                        except (json.JSONDecodeError, KeyError):
                            # If we can't parse the original, consider it a change
                            changes.append(field)
                    elif field == 'gen_ed_fulfillments':
                        # Compare gen ed fulfillments by querying existing fulfillments
                        cur.execute("""
                            SELECT gec.category_code
                            FROM course_gen_ed_fulfillments cgef
                            JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                            WHERE cgef.course_id = %s
                            ORDER BY gec.category_code
                        """, (original_course['id'],))
                        original_gen_eds = [row['category_code'] for row in cur.fetchall()]

                        # Compare sorted lists to check for actual changes
                        if sorted(original_gen_eds) != sorted(new_value or []):
                            changes.append(field)
                    elif field in original_course and original_course[field] != new_value:
                        changes.append(field)

            for field, value in course_data.items():
                if field == 'requisites':
                    # Handle requisites separately - store as JSONB
                    import json
                    requisites_json = json.dumps({"rules": value}) if value else None
                    update_fields.append("requisites = %s")
                    params.append(requisites_json)
                elif field == 'same_as_course_id':
                    # Handle same_as_course_id - convert course_id string to database ID
                    same_as_id = None
                    if value:
                        cur.execute("SELECT id FROM courses WHERE course_id = %s", (value,))
                        same_as_course = cur.fetchone()
                        if same_as_course:
                            same_as_id = same_as_course['id']
                    update_fields.append("same_as_course_id = %s")
                    params.append(same_as_id)
                elif field != 'gen_ed_fulfillments':
                    update_fields.append(f"{field} = %s")
                    params.append(value)

            # Update course fields if any
            if update_fields:
                update_fields.append("updated_at = NOW()")
                query = f"UPDATE courses SET {', '.join(update_fields)} WHERE course_id = %s RETURNING *"
                params.append(course_id)
                cur.execute(query, params)
                updated_course = cur.fetchone()
            else:
                # If no course fields to update, just get the current course
                cur.execute("SELECT * FROM courses WHERE course_id = %s", (course_id,))
                updated_course = cur.fetchone()

            # Handle gen ed fulfillments update
            if 'gen_ed_fulfillments' in course_data:
                # Remove existing gen ed fulfillments
                cur.execute("DELETE FROM course_gen_ed_fulfillments WHERE course_id = %s", (original_course['id'],))

                # Add new gen ed fulfillments
                for gen_ed_code in course_data['gen_ed_fulfillments']:
                    # Get or create gen ed category
                    cur.execute("SELECT id FROM gen_ed_categories WHERE category_code = %s", (gen_ed_code,))
                    gen_ed_cat = cur.fetchone()

                    if not gen_ed_cat:
                        cur.execute("""
                            INSERT INTO gen_ed_categories (category_code, category_name)
                            VALUES (%s, %s)
                            RETURNING id
                        """, (gen_ed_code, gen_ed_code))
                        gen_ed_cat = cur.fetchone()

                    # Insert course gen ed fulfillment
                    cur.execute("""
                        INSERT INTO course_gen_ed_fulfillments (course_id, gen_ed_category_id)
                        VALUES (%s, %s)
                    """, (original_course['id'], gen_ed_cat['id']))

            # Parse prerequisites JSONB for the updated course
            if updated_course and updated_course.get('requisites'):
                if isinstance(updated_course['requisites'], dict):
                    updated_course['requisites'] = updated_course['requisites'].get('rules', [])
                else:
                    updated_course['requisites'] = []
            else:
                updated_course['requisites'] = []

            # Log the update activity using pre-computed changes
            if changes:
                log_activity(
                        action_type='update',
                        resource_type='course',
                        resource_id=course_id,
                        resource_name=f"{course_id} \"{original_course['name']}\"",
                        description=f"Updated course {original_course['course_id']}",
                        details={
                            "fields_modified": changes,
                            "changes": course_data
                        },
                        previous_values={field: original_course.get(field) for field in changes if field in original_course},
                        new_values={field: course_data[field] for field in changes}
                    )

            conn.commit()
            return updated_course

@app.delete("/api/admin/courses/{course_id}")
def delete_course(course_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get course data before deletion for logging
            cur.execute("""
                SELECT c.*, d.code as department_code
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                WHERE c.course_id = %s
            """, (course_id,))
            course_to_delete = cur.fetchone()

            if not course_to_delete:
                raise HTTPException(status_code=404, detail="Course not found")

            cur.execute("DELETE FROM courses WHERE course_id = %s RETURNING course_id", (course_id,))
            cur.fetchone()  # Verify deletion succeeded

            # Log the deletion activity
            log_activity(
                action_type='delete',
                resource_type='course',
                resource_id=course_id,
                resource_name=f"{course_id} \"{course_to_delete['name']}\"",
                description=f"Deleted course {course_to_delete['department_code']} {course_to_delete['course_number']}",
                details={
                    "deleted_course_data": dict(course_to_delete)
                },
                previous_values=dict(course_to_delete)
            )

            conn.commit()
            return {"message": "Course deleted successfully", "course_id": course_id}

# Program Management
@app.post("/api/admin/programs")
def create_program(program: ProgramCreate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Generate program_id from name
            program_id = program.program_name.lower().replace(' ', '-').replace('&', 'and')

            cur.execute("""
                INSERT INTO programs (program_id, name, program_type, degree_type, description, total_credit_hours, requirements)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING *
            """, (
                program_id,
                program.program_name,
                program.program_type,
                program.degree_type,
                program.description,
                program.total_credits_required,
                json.dumps(program.requirements) if program.requirements else None
            ))

            new_program = cur.fetchone()

            # Log the activity
            log_activity(
                action_type='create',
                resource_type='program',
                resource_id=program_id,
                resource_name=f"{program.program_name} ({program.program_type})",
                description=f"Created new {program.program_type.lower()} \"{program.program_name}\"",
                details={
                    "program_type": program.program_type,
                    "degree_type": program.degree_type,
                    "total_credits": program.total_credits_required,
                    "requirements_count": len(program.requirements)
                },
                new_values={
                    "name": program.program_name,
                    "program_type": program.program_type,
                    "degree_type": program.degree_type,
                    "description": program.description,
                    "total_credits_required": program.total_credits_required
                }
            )

            conn.commit()
            return new_program

@app.get("/api/admin/programs")
def get_all_programs(
    program_type: Optional[str] = None,
    is_active: Optional[bool] = None,
    limit: int = 100,
    offset: int = 0
):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = "SELECT * FROM programs WHERE 1=1"
            params = []

            if program_type:
                query += " AND program_type = %s"
                params.append(program_type)

            if is_active is not None:
                query += " AND is_active = %s"
                params.append(is_active)

            query += " ORDER BY name LIMIT %s OFFSET %s"
            params.extend([limit, offset])

            cur.execute(query, params)
            programs = cur.fetchall()

            # Handle requirements for each program - JSONB is already parsed by PostgreSQL
            for program in programs:
                if program.get('requirements') is not None:
                    # If it's already a list/dict (parsed by PostgreSQL), use it directly
                    if isinstance(program['requirements'], (list, dict)):
                        # Keep as is - already parsed
                        pass
                    # If it's a string, parse it
                    elif isinstance(program['requirements'], str):
                        try:
                            program['requirements'] = json.loads(program['requirements'])
                        except (json.JSONDecodeError, TypeError):
                            program['requirements'] = []
                    else:
                        program['requirements'] = []
                else:
                    program['requirements'] = []

            return programs

@app.get("/api/admin/programs/{program_id}")
def get_program_for_admin(program_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT * FROM programs WHERE program_id = %s", (program_id,))

            program = cur.fetchone()
            if not program:
                raise HTTPException(status_code=404, detail="Program not found")

            # Handle requirements - JSONB is already parsed by PostgreSQL
            if program.get('requirements') is not None:
                # If it's already a list/dict (parsed by PostgreSQL), use it directly
                if isinstance(program['requirements'], (list, dict)):
                    # Keep as is - already parsed
                    pass
                # If it's a string, parse it
                elif isinstance(program['requirements'], str):
                    try:
                        program['requirements'] = json.loads(program['requirements'])
                    except (json.JSONDecodeError, TypeError):
                        program['requirements'] = []
                else:
                    program['requirements'] = []
            else:
                program['requirements'] = []

            return program

@app.put("/api/admin/programs/{program_id}")
def update_program(program_id: str, program_update: ProgramUpdate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Build dynamic update query
            update_fields = []
            params = []

            update_data = program_update.model_dump(exclude_unset=True)

            # Map frontend field names to database field names
            field_mapping = {
                'program_name': 'name',
                'total_credits_required': 'total_credit_hours'
            }

            for field, value in update_data.items():
                if field == 'requirements':
                    # Handle requirements JSON serialization
                    update_fields.append("requirements = %s")
                    params.append(json.dumps(value) if value else None)
                else:
                    db_field = field_mapping.get(field, field)
                    update_fields.append(f"{db_field} = %s")
                    params.append(value)

            if not update_fields:
                raise HTTPException(status_code=400, detail="No fields to update")

            update_fields.append("updated_at = NOW()")
            query = f"UPDATE programs SET {', '.join(update_fields)} WHERE program_id = %s RETURNING *"
            params.append(program_id)

            cur.execute(query, params)
            updated_program = cur.fetchone()

            if not updated_program:
                raise HTTPException(status_code=404, detail="Program not found")

            # Handle requirements - JSONB is already parsed by PostgreSQL
            if updated_program.get('requirements') is not None:
                # If it's already a list/dict (parsed by PostgreSQL), use it directly
                if isinstance(updated_program['requirements'], (list, dict)):
                    # Keep as is - already parsed
                    pass
                # If it's a string, parse it
                elif isinstance(updated_program['requirements'], str):
                    try:
                        updated_program['requirements'] = json.loads(updated_program['requirements'])
                    except (json.JSONDecodeError, TypeError):
                        updated_program['requirements'] = []
                else:
                    updated_program['requirements'] = []
            else:
                updated_program['requirements'] = []

            conn.commit()
            return updated_program

@app.delete("/api/admin/programs/{program_id}")
def delete_program(program_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get program data before deletion for logging
            cur.execute("SELECT * FROM programs WHERE program_id = %s", (program_id,))
            program_to_delete = cur.fetchone()

            if not program_to_delete:
                raise HTTPException(status_code=404, detail="Program not found")

            cur.execute("DELETE FROM programs WHERE program_id = %s RETURNING program_id", (program_id,))
            cur.fetchone()  # Verify deletion succeeded

            # Log the deletion activity
            log_activity(
                action_type='delete',
                resource_type='program',
                resource_id=program_id,
                resource_name=f"{program_to_delete['name']} ({program_to_delete['program_type']})",
                description=f"Deleted {program_to_delete['program_type'].lower()} \"{program_to_delete['name']}\"",
                details={
                    "deleted_program_data": dict(program_to_delete)
                },
                previous_values=dict(program_to_delete)
            )

            conn.commit()
            return {"message": "Program deleted successfully", "program_id": program_id}

# Bulk Operations
class BulkOperationRequest(BaseModel):
    operation: str
    ids: List[str]

@app.post("/api/admin/courses/bulk")
def bulk_course_operations(request: BulkOperationRequest):
    if request.operation not in ['activate', 'deactivate', 'delete']:
        raise HTTPException(status_code=400, detail="Invalid operation")

    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if request.operation == 'delete':
                cur.execute(
                    "DELETE FROM courses WHERE course_id = ANY(%s) RETURNING course_id",
                    (request.ids,)
                )
            else:
                is_active = request.operation == 'activate'
                cur.execute(
                    "UPDATE courses SET is_active = %s WHERE course_id = ANY(%s) RETURNING course_id",
                    (is_active, request.ids)
                )

            affected = cur.fetchall()
            affected_course_ids = [row['course_id'] for row in affected]

            # Log bulk operation activity
            if affected_course_ids:
                log_activity(
                    action_type='bulk_operation',
                    resource_type='course',
                    resource_id=f"bulk_{request.operation}",
                    resource_name=", ".join(affected_course_ids),
                    description=f"Bulk {request.operation}d {len(affected_course_ids)} courses",
                    details={
                        "operation": request.operation,
                        "affected_courses": affected_course_ids,
                        "count": len(affected_course_ids)
                    }
                )

            conn.commit()

            return {
                "message": f"Successfully {request.operation}d {len(affected)} courses",
                "affected_courses": affected_course_ids
            }

@app.post("/api/admin/programs/bulk")
def bulk_program_operations(request: BulkOperationRequest):
    if request.operation not in ['activate', 'deactivate', 'delete']:
        raise HTTPException(status_code=400, detail="Invalid operation")

    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if request.operation == 'delete':
                cur.execute(
                    "DELETE FROM programs WHERE program_id = ANY(%s) RETURNING program_id",
                    (request.ids,)
                )
            else:
                is_active = request.operation == 'activate'
                cur.execute(
                    "UPDATE programs SET is_active = %s WHERE program_id = ANY(%s) RETURNING program_id",
                    (is_active, request.ids)
                )

            affected = cur.fetchall()
            affected_program_ids = [row['program_id'] for row in affected]

            # Log bulk operation activity
            if affected_program_ids:
                log_activity(
                    action_type='bulk_operation',
                    resource_type='program',
                    resource_id=f"bulk_{request.operation}",
                    resource_name=", ".join(affected_program_ids),
                    description=f"Bulk {request.operation}d {len(affected_program_ids)} programs",
                    details={
                        "operation": request.operation,
                        "affected_programs": affected_program_ids,
                        "count": len(affected_program_ids)
                    }
                )

            conn.commit()

            return {
                "message": f"Successfully {request.operation}d {len(affected)} programs",
                "affected_programs": affected_program_ids
            }

# Activity Tracking Endpoints
@app.get("/api/admin/activities")
def get_activities(
    resource_type: Optional[str] = None,
    action_type: Optional[str] = None,
    user_id: Optional[str] = None,
    days_back: int = 30,
    limit: int = 50,
    offset: int = 0
):
    """Get admin activities with optional filtering"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Build WHERE conditions
            conditions = ["created_at >= NOW() - INTERVAL '%s days'"]
            params = [days_back]

            if resource_type:
                conditions.append("resource_type = %s")
                params.append(resource_type)

            if action_type:
                conditions.append("action_type = %s")
                params.append(action_type)

            if user_id:
                conditions.append("user_id = %s")
                params.append(user_id)

            where_clause = " AND ".join(conditions)

            # Get total count
            cur.execute(f"""
                SELECT COUNT(*) as total
                FROM admin_activities
                WHERE {where_clause}
            """, params)
            total = cur.fetchone()['total']

            # Get activities
            params.extend([limit, offset])
            cur.execute(f"""
                SELECT
                    id, action_type, resource_type, resource_id, resource_name,
                    description, user_name, user_id, details,
                    previous_values, new_values, created_at
                FROM admin_activities
                WHERE {where_clause}
                ORDER BY created_at DESC
                LIMIT %s OFFSET %s
            """, params)

            activities = cur.fetchall()

            # Convert datetime objects to ISO strings for proper JSON serialization
            for activity in activities:
                if activity.get('created_at'):
                    # Add 'Z' to indicate UTC timezone since PostgreSQL timestamps are in UTC
                    activity['created_at'] = activity['created_at'].isoformat() + 'Z'

            return {
                "activities": activities,
                "total": total,
                "limit": limit,
                "offset": offset
            }

@app.get("/api/admin/activities/recent")
def get_recent_activities(limit: int = 10):
    """Get recent activities for dashboard display"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT * FROM get_recent_activities(%s)
            """, (limit,))

            activities = cur.fetchall()

            # Convert datetime objects to ISO strings for proper JSON serialization
            for activity in activities:
                if activity.get('created_at'):
                    # Add 'Z' to indicate UTC timezone since PostgreSQL timestamps are in UTC
                    activity['created_at'] = activity['created_at'].isoformat() + 'Z'

            return activities

@app.get("/api/admin/activities/stats")
def get_activity_stats(days_back: int = 30):
    """Get activity statistics for dashboard"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT * FROM get_activity_stats(%s)
            """, (days_back,))

            stats = cur.fetchone()
            return stats

@app.post("/api/admin/activities/cleanup")
def cleanup_old_activities(days_old: int = 30):
    """Clean up activities older than specified days"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT cleanup_old_activities(%s) as deleted_count
            """, (days_old,))
            result = cur.fetchone()
            return {
                "success": True,
                "deleted_count": result['deleted_count'],
                "message": f"Cleaned up {result['deleted_count']} activities older than {days_old} days"
            }

# Gen Ed Category Management Endpoints
@app.get("/api/gen-ed/categories")
def get_gen_ed_categories(include_inactive: bool = False):
    """Get all gen ed categories"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = "SELECT * FROM gen_ed_categories"
            params = []

            if not include_inactive:
                query += " WHERE is_active = %s"
                params.append(True)

            query += """ ORDER BY
                CASE category_group
                    WHEN 'First-Year Foundations' THEN 1
                    WHEN 'Focus Capacities' THEN 2
                    WHEN 'Reflection and Integration' THEN 3
                    WHEN 'Additional Requirements' THEN 4
                    ELSE 5
                END, category_code"""

            cur.execute(query, params)
            return cur.fetchall()

@app.get("/api/gen-ed/categories/grouped")
def get_gen_ed_categories_grouped(include_inactive: bool = False):
    """Get gen ed categories grouped by category_group"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = """
                SELECT
                    category_group,
                    json_agg(
                        json_build_object(
                            'id', id,
                            'category_code', category_code,
                            'category_name', category_name,
                            'description', description,
                            'category_group', category_group,
                            'is_active', is_active,
                            'created_at', created_at,
                            'updated_at', updated_at
                        ) ORDER BY category_code
                    ) as categories
                FROM gen_ed_categories
            """
            params = []

            if not include_inactive:
                query += " WHERE is_active = %s"
                params.append(True)

            query += """
                GROUP BY category_group
                ORDER BY
                    CASE category_group
                        WHEN 'First-Year Foundations' THEN 1
                        WHEN 'Focus Capacities' THEN 2
                        WHEN 'Reflection and Integration' THEN 3
                        WHEN 'Additional Requirements' THEN 4
                        ELSE 5
                    END
            """

            cur.execute(query, params)
            groups_data = cur.fetchall()

            # Transform to the expected format
            groups = []
            total_categories = 0

            for group_data in groups_data:
                categories = group_data['categories']
                groups.append({
                    'category_group': group_data['category_group'],
                    'categories': categories
                })
                total_categories += len(categories)

            return {
                'groups': groups,
                'total': total_categories
            }

@app.get("/api/gen-ed/categories/{category_id}")
def get_gen_ed_category(category_id: int):
    """Get a single gen ed category"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT * FROM gen_ed_categories WHERE id = %s", (category_id,))
            category = cur.fetchone()

            if not category:
                raise HTTPException(status_code=404, detail="Gen ed category not found")

            return category

@app.post("/api/gen-ed/categories")
def create_gen_ed_category(category: GenEdCategoryCreate):
    """Create a new gen ed category"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            try:
                cur.execute("""
                    INSERT INTO gen_ed_categories
                    (category_code, category_name, description, category_group, is_active)
                    VALUES (%s, %s, %s, %s, %s)
                    RETURNING *
                """, (
                    category.category_code.upper(),
                    category.category_name,
                    category.description,
                    category.category_group,
                    category.is_active
                ))

                new_category = cur.fetchone()

                # Log the activity
                log_activity(
                    action_type='create',
                    resource_type='gen_ed_category',
                    resource_id=str(new_category['id']),
                    resource_name=f"{category.category_code} - {category.category_name}",
                    description=f"Created gen ed category {category.category_code}",
                    details={
                        "category_code": category.category_code,
                        "category_group": category.category_group
                    },
                    new_values=dict(category),
                    conn=conn,
                    cur=cur
                )

                conn.commit()
                return new_category

            except psycopg2.IntegrityError:
                conn.rollback()
                raise HTTPException(status_code=400, detail="Category code already exists")

@app.put("/api/gen-ed/categories/{category_id}")
def update_gen_ed_category(category_id: int, category_update: GenEdCategoryUpdate):
    """Update an existing gen ed category"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get original category for logging
            cur.execute("SELECT * FROM gen_ed_categories WHERE id = %s", (category_id,))
            original_category = cur.fetchone()
            if not original_category:
                raise HTTPException(status_code=404, detail="Gen ed category not found")

            # Build dynamic update query
            update_fields = []
            params = []
            update_data = category_update.model_dump(exclude_unset=True)

            for field, value in update_data.items():
                if field == 'category_code' and value:
                    value = value.upper()
                update_fields.append(f"{field} = %s")
                params.append(value)

            if not update_fields:
                raise HTTPException(status_code=400, detail="No fields to update")

            update_fields.append("updated_at = NOW()")
            query = f"UPDATE gen_ed_categories SET {', '.join(update_fields)} WHERE id = %s RETURNING *"
            params.append(category_id)

            try:
                cur.execute(query, params)
                updated_category = cur.fetchone()

                # Log the activity
                log_activity(
                    action_type='update',
                    resource_type='gen_ed_category',
                    resource_id=str(category_id),
                    resource_name=f"{updated_category['category_code']} - {updated_category['category_name']}",
                    description=f"Updated gen ed category {updated_category['category_code']}",
                    details={
                        "fields_modified": list(update_data.keys()),
                        "changes": update_data
                    },
                    previous_values={field: original_category.get(field) for field in update_data.keys()},
                    new_values=update_data,
                    conn=conn,
                    cur=cur
                )

                conn.commit()
                return updated_category

            except psycopg2.IntegrityError:
                conn.rollback()
                raise HTTPException(status_code=400, detail="Category code already exists")

@app.delete("/api/gen-ed/categories/{category_id}")
def delete_gen_ed_category(category_id: int):
    """Delete a gen ed category"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get category data before deletion
            cur.execute("SELECT * FROM gen_ed_categories WHERE id = %s", (category_id,))
            category_to_delete = cur.fetchone()

            if not category_to_delete:
                raise HTTPException(status_code=404, detail="Gen ed category not found")

            # Check if category is used by any courses
            cur.execute("""
                SELECT COUNT(*) as usage_count
                FROM course_gen_ed_fulfillments
                WHERE gen_ed_category_id = %s
            """, (category_id,))
            usage = cur.fetchone()

            if usage['usage_count'] > 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cannot delete category: it is used by {usage['usage_count']} course(s)"
                )

            cur.execute("DELETE FROM gen_ed_categories WHERE id = %s", (category_id,))

            # Log the activity
            log_activity(
                action_type='delete',
                resource_type='gen_ed_category',
                resource_id=str(category_id),
                resource_name=f"{category_to_delete['category_code']} - {category_to_delete['category_name']}",
                description=f"Deleted gen ed category {category_to_delete['category_code']}",
                details={
                    "deleted_category_data": dict(category_to_delete)
                },
                previous_values=dict(category_to_delete),
                conn=conn,
                cur=cur
            )

            conn.commit()
            return {"message": "Gen ed category deleted successfully", "id": category_id}

@app.patch("/api/gen-ed/categories/{category_id}/toggle-status")
def toggle_gen_ed_category_status(category_id: int):
    """Toggle the active status of a gen ed category"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get current status
            cur.execute("SELECT * FROM gen_ed_categories WHERE id = %s", (category_id,))
            category = cur.fetchone()

            if not category:
                raise HTTPException(status_code=404, detail="Gen ed category not found")

            # Toggle status
            new_status = not category['is_active']
            cur.execute("""
                UPDATE gen_ed_categories
                SET is_active = %s, updated_at = NOW()
                WHERE id = %s
                RETURNING *
            """, (new_status, category_id))

            updated_category = cur.fetchone()

            # Log the activity
            action_type = 'activate' if new_status else 'deactivate'
            log_activity(
                action_type=action_type,
                resource_type='gen_ed_category',
                resource_id=str(category_id),
                resource_name=f"{category['category_code']} - {category['category_name']}",
                description=f"{'Activated' if new_status else 'Deactivated'} gen ed category {category['category_code']}",
                details={
                    "previous_status": category['is_active'],
                    "new_status": new_status
                },
                previous_values={"is_active": category['is_active']},
                new_values={"is_active": new_status},
                conn=conn,
                cur=cur
            )

            conn.commit()
            return updated_category

@app.get("/api/gen-ed/categories/search")
def search_gen_ed_categories(q: str, limit: int = 20):
    """Search gen ed categories"""
    if not q or len(q) < 1:
        return []

    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            search_pattern = f"%{q}%"
            cur.execute("""
                SELECT * FROM gen_ed_categories
                WHERE
                    category_code ILIKE %s OR
                    category_name ILIKE %s OR
                    description ILIKE %s OR
                    category_group ILIKE %s
                ORDER BY
                    CASE WHEN category_code ILIKE %s THEN 1 ELSE 2 END,
                    CASE category_group
                        WHEN 'First-Year Foundations' THEN 1
                        WHEN 'Focus Capacities' THEN 2
                        WHEN 'Reflection and Integration' THEN 3
                        WHEN 'Additional Requirements' THEN 4
                        ELSE 5
                    END, category_code
                LIMIT %s
            """, (search_pattern, search_pattern, search_pattern, search_pattern, f"{q}%", limit))

            return cur.fetchall()

@app.get("/api/gen-ed/category-groups")
def get_gen_ed_category_groups():
    """Get available category groups"""
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT category_group
                FROM gen_ed_categories
                GROUP BY category_group
                ORDER BY
                    CASE category_group
                        WHEN 'First-Year Foundations' THEN 1
                        WHEN 'Focus Capacities' THEN 2
                        WHEN 'Reflection and Integration' THEN 3
                        WHEN 'Additional Requirements' THEN 4
                        ELSE 5
                    END
            """)

            groups = cur.fetchall()
            return [group['category_group'] for group in groups]

@app.post("/api/gen-ed/categories/bulk-update")
def bulk_update_gen_ed_categories(updates: dict):
    """Bulk update gen ed categories"""
    update_list = updates.get('updates', [])

    if not update_list:
        raise HTTPException(status_code=400, detail="No updates provided")

    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            updated_categories = []

            for update_item in update_list:
                category_id = update_item.get('id')
                update_data = update_item.get('data', {})

                if not category_id or not update_data:
                    continue

                # Build update query for this category
                update_fields = []
                params = []

                for field, value in update_data.items():
                    if field == 'category_code' and value:
                        value = value.upper()
                    update_fields.append(f"{field} = %s")
                    params.append(value)

                if update_fields:
                    update_fields.append("updated_at = NOW()")
                    query = f"UPDATE gen_ed_categories SET {', '.join(update_fields)} WHERE id = %s RETURNING *"
                    params.append(category_id)

                    cur.execute(query, params)
                    updated_category = cur.fetchone()
                    if updated_category:
                        updated_categories.append(updated_category)

            # Log bulk operation
            if updated_categories:
                category_ids = [str(cat['id']) for cat in updated_categories]
                log_activity(
                    action_type='bulk_operation',
                    resource_type='gen_ed_category',
                    resource_id=f"bulk_update",
                    resource_name=", ".join([cat['category_code'] for cat in updated_categories]),
                    description=f"Bulk updated {len(updated_categories)} gen ed categories",
                    details={
                        "operation": "bulk_update",
                        "affected_categories": category_ids,
                        "count": len(updated_categories)
                    },
                    conn=conn,
                    cur=cur
                )

            conn.commit()
            return updated_categories


# In-memory cache for catalog transfer stats
_catalog_stats_cache = {
    'data': None,
    'timestamp': None,
    'expiry_seconds': 3600  # 1 hour
}

# Analytics endpoint for catalog transfer tracking
@app.get("/api/admin/analytics/catalog-transfer")
def get_catalog_transfer_stats():
    """
    Get analytics about catalog transfer progress by comparing
    UNC catalog data with Pathfinder database
    """
    import requests
    from bs4 import BeautifulSoup
    from datetime import datetime, timedelta
    import time
    from concurrent.futures import ThreadPoolExecutor, as_completed

    # Check cache first
    cache = _catalog_stats_cache
    if cache['data'] is not None and cache['timestamp'] is not None:
        elapsed = (datetime.now() - cache['timestamp']).total_seconds()
        if elapsed < cache['expiry_seconds']:
            # Return cached data
            print(f"Returning cached analytics data (age: {elapsed:.0f}s)")
            return cache['data']
        else:
            print(f"Cache expired (age: {elapsed:.0f}s), refreshing...")

    # Helper function for concurrent scraping with retry logic
    def scrape_department_courses(session, dept_code, max_retries=3):
        """Scrape a single department's courses with rate limiting and retry logic"""
        for attempt in range(max_retries):
            try:
                # Progressive backoff: 0.3s, 0.6s, 1.2s
                sleep_time = 0.3 * (2 ** attempt)
                time.sleep(sleep_time)

                course_url = f'https://catalog.unc.edu/courses/{dept_code.lower()}/'
                course_response = session.get(course_url, timeout=15)
                course_soup = BeautifulSoup(course_response.content, 'html.parser')

                # Count courses in the department
                course_div = course_soup.find('div', id='sc_sccoursedescs')
                course_count = 0
                if course_div:
                    # Count direct children of the div (each is a course)
                    course_count = len(course_div.find_all('div', class_='courseblock', recursive=False))
                    if course_count == 0:
                        # Alternative: count by looking for course titles
                        course_count = len(course_div.find_all('p', class_='courseblocktitle'))

                return (dept_code, course_count)
            except Exception as e:
                if attempt < max_retries - 1:
                    print(f"Error scraping {dept_code} (attempt {attempt + 1}/{max_retries}): {e}. Retrying...")
                    time.sleep(1)  # Extra delay before retry
                else:
                    print(f"Failed to scrape {dept_code} after {max_retries} attempts: {e}")
                    return (dept_code, 0)

    try:
        conn = get_db_connection()
        cur = conn.cursor(cursor_factory=RealDictCursor)

        # Create session for connection reuse
        session = requests.Session()

        # ===== SCRAPE UNC CATALOG DATA =====

        # 1. Get total departments from catalog
        try:
            dept_response = session.get('https://catalog.unc.edu/courses/#text', timeout=10)
            dept_soup = BeautifulSoup(dept_response.content, 'html.parser')
            dept_div = dept_soup.find('div', id='atozindex')
            catalog_departments = []

            if dept_div:
                dept_items = dept_div.find_all('li')
                for item in dept_items:
                    link = item.find('a', href=True)
                    if link:
                        # Extract 4-letter department code from href like "/courses/aero/"
                        href = link['href']
                        dept_code = href.strip('/').split('/')[-1].upper()
                        if len(dept_code) >= 2:  # Valid department code
                            catalog_departments.append(dept_code)
        except Exception as e:
            print(f"Error scraping departments: {e}")
            catalog_departments = []

        # 2. Get total programs from catalog
        try:
            prog_response = session.get('https://catalog.unc.edu/undergraduate/programs-study/', timeout=10)
            prog_soup = BeautifulSoup(prog_response.content, 'html.parser')
            catalog_majors = []
            catalog_minors = []

            # Find all li elements that contain program links
            li_items = prog_soup.find_all('li')
            for item in li_items:
                link = item.find('a', href=True)
                if link:
                    text = link.get_text()
                    if 'Major' in text:
                        catalog_majors.append(text.strip())
                    elif 'Minor' in text:
                        catalog_minors.append(text.strip())
        except Exception as e:
            print(f"Error scraping programs: {e}")
            catalog_majors = []
            catalog_minors = []

        # 3. Get courses by department from catalog using concurrent scraping
        catalog_courses_by_dept = {}
        catalog_total_courses = 0

        print(f"Starting concurrent scraping of {len(catalog_departments)} departments...")

        # Use ThreadPoolExecutor for parallel scraping (3 workers to be less aggressive)
        with ThreadPoolExecutor(max_workers=3) as executor:
            # Submit all scraping tasks
            future_to_dept = {
                executor.submit(scrape_department_courses, session, dept): dept
                for dept in catalog_departments
            }

            # Collect results as they complete
            for future in as_completed(future_to_dept):
                dept_code, course_count = future.result()
                catalog_courses_by_dept[dept_code] = course_count
                catalog_total_courses += course_count

        print(f"Finished scraping {len(catalog_departments)} departments, found {catalog_total_courses} courses")

        # ===== QUERY PATHFINDER DATABASE =====

        # Get Pathfinder departments
        cur.execute("SELECT code FROM departments")
        pathfinder_departments = [row['code'] for row in cur.fetchall()]

        # Get Pathfinder programs
        cur.execute("SELECT program_type FROM programs WHERE is_active = true")
        programs = cur.fetchall()
        pathfinder_majors = sum(1 for p in programs if p['program_type'] == 'Major')
        pathfinder_minors = sum(1 for p in programs if p['program_type'] == 'Minor')

        # Get Pathfinder courses total
        cur.execute("SELECT COUNT(*) as count FROM courses WHERE is_active = true")
        pathfinder_total_courses = cur.fetchone()['count']

        # Get Pathfinder courses by department
        cur.execute("""
            SELECT d.code, COUNT(c.id) as count
            FROM departments d
            LEFT JOIN courses c ON c.department_id = d.id AND c.is_active = true
            GROUP BY d.code
            ORDER BY d.code
        """)
        pathfinder_courses_by_dept = {row['code']: row['count'] for row in cur.fetchall()}

        # ===== CALCULATE STATISTICS =====

        # Department stats
        catalog_dept_count = len(catalog_departments)
        pathfinder_dept_count = len(pathfinder_departments)
        dept_percentage = (pathfinder_dept_count / catalog_dept_count * 100) if catalog_dept_count > 0 else 0

        # Program stats
        catalog_major_count = len(catalog_majors)
        catalog_minor_count = len(catalog_minors)
        catalog_program_count = catalog_major_count + catalog_minor_count
        pathfinder_program_count = pathfinder_majors + pathfinder_minors
        program_percentage = (pathfinder_program_count / catalog_program_count * 100) if catalog_program_count > 0 else 0

        # Course stats
        course_percentage = (pathfinder_total_courses / catalog_total_courses * 100) if catalog_total_courses > 0 else 0

        # Courses by department comparison
        dept_comparison = []
        for dept in sorted(catalog_departments):
            catalog_count = catalog_courses_by_dept.get(dept, 0)
            pathfinder_count = pathfinder_courses_by_dept.get(dept, 0)
            if catalog_count > 0:  # Only include departments with courses in catalog
                dept_comparison.append({
                    'department_code': dept,
                    'catalog_count': catalog_count,
                    'pathfinder_count': pathfinder_count,
                    'percentage': (pathfinder_count / catalog_count * 100) if catalog_count > 0 else 0
                })

        # ===== RETURN RESPONSE =====

        response = {
            'departments': {
                'catalog_total': catalog_dept_count,
                'pathfinder_total': pathfinder_dept_count,
                'percentage': round(dept_percentage, 1),
                'missing': catalog_dept_count - pathfinder_dept_count
            },
            'programs': {
                'catalog_total': catalog_program_count,
                'catalog_majors': catalog_major_count,
                'catalog_minors': catalog_minor_count,
                'pathfinder_total': pathfinder_program_count,
                'pathfinder_majors': pathfinder_majors,
                'pathfinder_minors': pathfinder_minors,
                'percentage': round(program_percentage, 1),
                'missing': catalog_program_count - pathfinder_program_count
            },
            'courses': {
                'catalog_total': catalog_total_courses,
                'pathfinder_total': pathfinder_total_courses,
                'percentage': round(course_percentage, 1),
                'missing': catalog_total_courses - pathfinder_total_courses
            },
            'courses_by_department': dept_comparison,
            'last_updated': datetime.now().isoformat()
        }

        cur.close()
        conn.close()

        # Store in cache before returning
        _catalog_stats_cache['data'] = response
        _catalog_stats_cache['timestamp'] = datetime.now()
        print(f"Cached fresh analytics data")

        return response

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error fetching catalog transfer stats: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)