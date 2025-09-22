import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import psycopg2
from psycopg2.extras import RealDictCursor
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

class CourseCreate(BaseModel):
    department: str
    course_number: str
    name: str
    description: str
    credits: str
    grading_status: str = "Letter Grade"
    gen_ed_fulfillments: List[str] = []
    prerequisites: Optional[Dict[str, Any]] = None  # JSON structure for complex prerequisites

class CourseUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    credits: Optional[str] = None
    grading_status: Optional[str] = None
    gen_ed_fulfillments: Optional[List[str]] = None
    prerequisites: Optional[Dict[str, Any]] = None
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
    degree_type: Optional[str] = Field(None, pattern="^(B\.A\.|B\.S\.)$")
    description: str
    total_credits_required: int
    sections: List[Dict[str, Any]] = []

class ProgramUpdate(BaseModel):
    program_name: Optional[str] = None
    program_type: Optional[str] = None
    degree_type: Optional[str] = None
    description: Optional[str] = None
    total_credits_required: Optional[int] = None
    sections: Optional[List[Dict[str, Any]]] = None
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

# API Endpoints
## Course Endpoints
@app.get("/")
def read_root():
    return {"message": "UNC Course API", "version": "1.0"}

@app.get("/api/courses/search")
def search_courses(q: str, limit: int = 20):
    if not q or len(q) < 1:
        return []
    
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Use the full-text search that we know works
            cur.execute("""
                SELECT c.*, d.code as department_code
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                WHERE c.search_vector @@ plainto_tsquery('english', %s)
                ORDER BY ts_rank(c.search_vector, plainto_tsquery('english', %s)) DESC
                LIMIT %s
            """, (q, q, limit))
            
            results = cur.fetchall()
            
            # If no results with full-text, try simple ILIKE as fallback
            if not results:
                search_pattern = f"%{q}%"
                cur.execute("""
                    SELECT c.*, d.code as department_code
                    FROM courses c
                    JOIN departments d ON c.department_id = d.id
                    WHERE 
                        c.course_id ILIKE %s OR 
                        c.name ILIKE %s OR 
                        d.code ILIKE %s
                    ORDER BY c.course_id
                    LIMIT %s
                """, (search_pattern, search_pattern, search_pattern, limit))
                
                results = cur.fetchall()
            
            return results if results else []

@app.get("/api/courses/{course_id}", response_model=Course)
def get_course(course_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT c.*, d.code as department_code
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                WHERE c.course_id = %s
            """, (course_id,))
            
            course = cur.fetchone()
            if not course:
                raise HTTPException(status_code=404, detail="Course not found")
            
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
def get_department_courses(dept_code: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("""
                SELECT c.*, d.code as department_code
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                WHERE d.code = %s
                ORDER BY c.course_number
            """, (dept_code.upper(),))
            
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

# Course Management
@app.post("/api/admin/courses")
def create_course(course: CourseCreate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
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

            # Create course with prerequisites stored as JSON
            prerequisites_json = None
            if course.prerequisites:
                import json
                prerequisites_json = json.dumps(course.prerequisites)

            cur.execute("""
                INSERT INTO courses (department_id, course_number, course_id, name, description, credits, grading_status, requisites_note)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING *
            """, (
                dept['id'],
                course.course_number,
                course_id,
                course.name,
                course.description,
                course.credits,
                course.grading_status,
                prerequisites_json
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

            # Parse prerequisites JSON for the returned course
            import json
            if new_course and new_course.get('requisites_note'):
                try:
                    prereq_data = json.loads(new_course['requisites_note'])
                    new_course['requisites'] = prereq_data.get('rules', [])
                except (json.JSONDecodeError, KeyError):
                    new_course['requisites'] = []
            else:
                new_course['requisites'] = []

            conn.commit()
            return new_course

@app.get("/api/admin/courses")
def get_all_courses(
    department: Optional[str] = None,
    is_active: Optional[bool] = None,
    limit: int = 100,
    offset: int = 0
):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            query = """
                SELECT c.*, d.code as department_code,
                       COALESCE(
                           ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                           ARRAY[]::text[]
                       ) as gen_ed_fulfillments
                FROM courses c
                JOIN departments d ON c.department_id = d.id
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

            query += """ GROUP BY c.id, d.code
                        ORDER BY d.code, c.course_number
                        LIMIT %s OFFSET %s"""
            params.extend([limit, offset])

            cur.execute(query, params)
            courses = cur.fetchall()

            # Parse prerequisites JSON for each course
            import json
            for course in courses:
                if course['requisites_note']:
                    try:
                        prereq_data = json.loads(course['requisites_note'])
                        course['requisites'] = prereq_data.get('rules', [])
                    except (json.JSONDecodeError, KeyError):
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
                       COALESCE(
                           ARRAY_AGG(gec.category_code) FILTER (WHERE gec.category_code IS NOT NULL),
                           ARRAY[]::text[]
                       ) as gen_ed_fulfillments
                FROM courses c
                JOIN departments d ON c.department_id = d.id
                LEFT JOIN course_gen_ed_fulfillments cgef ON c.id = cgef.course_id
                LEFT JOIN gen_ed_categories gec ON cgef.gen_ed_category_id = gec.id
                WHERE c.course_id = %s
                GROUP BY c.id, d.code
            """, (course_id,))

            course = cur.fetchone()
            if not course:
                raise HTTPException(status_code=404, detail="Course not found")

            # Parse prerequisites JSON
            import json
            if course['requisites_note']:
                try:
                    prereq_data = json.loads(course['requisites_note'])
                    course['requisites'] = prereq_data.get('rules', [])
                except (json.JSONDecodeError, KeyError):
                    course['requisites'] = []
            else:
                course['requisites'] = []

            return course

@app.put("/api/admin/courses/{course_id}")
def update_course(course_id: str, course_update: CourseUpdate):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Get course ID first
            cur.execute("SELECT id FROM courses WHERE course_id = %s", (course_id,))
            course_record = cur.fetchone()
            if not course_record:
                raise HTTPException(status_code=404, detail="Course not found")

            # Build dynamic update query
            update_fields = []
            params = []
            course_data = course_update.model_dump(exclude_unset=True)

            for field, value in course_data.items():
                if field == 'prerequisites':
                    # Handle prerequisites separately
                    import json
                    prerequisites_json = json.dumps(value) if value else None
                    update_fields.append("requisites_note = %s")
                    params.append(prerequisites_json)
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
                cur.execute("DELETE FROM course_gen_ed_fulfillments WHERE course_id = %s", (course_record['id'],))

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
                    """, (course_record['id'], gen_ed_cat['id']))

            # Parse prerequisites JSON for the updated course
            import json
            if updated_course and updated_course.get('requisites_note'):
                try:
                    prereq_data = json.loads(updated_course['requisites_note'])
                    updated_course['requisites'] = prereq_data.get('rules', [])
                except (json.JSONDecodeError, KeyError):
                    updated_course['requisites'] = []
            else:
                updated_course['requisites'] = []

            conn.commit()
            return updated_course

@app.delete("/api/admin/courses/{course_id}")
def delete_course(course_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("DELETE FROM courses WHERE course_id = %s RETURNING course_id", (course_id,))
            deleted = cur.fetchone()

            if not deleted:
                raise HTTPException(status_code=404, detail="Course not found")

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
                INSERT INTO programs (program_id, name, program_type, degree_type, description, total_credit_hours)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING *
            """, (
                program_id,
                program.program_name,
                program.program_type,
                program.degree_type,
                program.description,
                program.total_credits_required
            ))

            new_program = cur.fetchone()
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
            return cur.fetchall()

@app.get("/api/admin/programs/{program_id}")
def get_program_for_admin(program_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT * FROM programs WHERE program_id = %s", (program_id,))

            program = cur.fetchone()
            if not program:
                raise HTTPException(status_code=404, detail="Program not found")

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
                if field != 'sections':  # Handle sections separately if needed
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

            conn.commit()
            return updated_program

@app.delete("/api/admin/programs/{program_id}")
def delete_program(program_id: str):
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("DELETE FROM programs WHERE program_id = %s RETURNING program_id", (program_id,))
            deleted = cur.fetchone()

            if not deleted:
                raise HTTPException(status_code=404, detail="Program not found")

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
            conn.commit()

            return {
                "message": f"Successfully {request.operation}d {len(affected)} courses",
                "affected_courses": [row['course_id'] for row in affected]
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
            conn.commit()

            return {
                "message": f"Successfully {request.operation}d {len(affected)} programs",
                "affected_programs": [row['program_id'] for row in affected]
            }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)