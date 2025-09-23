-- Enhanced UNC Course Planning Database Schema
-- PostgreSQL with comprehensive support for complex programs and course requirements
-- Designed for pathfinder platform with admin dashboard support

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgvector";

-- ============================================================================
-- CORE REFERENCE TABLES
-- ============================================================================

-- Departments table
CREATE TABLE departments (
    id SERIAL PRIMARY KEY,
    code VARCHAR(10) UNIQUE NOT NULL, -- 'COMP', 'BIOL', etc.
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- COURSES SYSTEM
-- ============================================================================

-- Enhanced courses table
CREATE TABLE courses (
    id SERIAL PRIMARY KEY,
    department_id INTEGER NOT NULL REFERENCES departments(id),
    course_number VARCHAR(10) NOT NULL, -- '110', '101L', '493H'
    course_id VARCHAR(20) UNIQUE NOT NULL, -- 'COMP 110' (generated)
    name TEXT NOT NULL,
    description TEXT,
    credits VARCHAR(10) NOT NULL, -- Support ranges like '3-6'
    grading_status VARCHAR(20) NOT NULL DEFAULT 'Letter Grade', -- 'Letter Grade', 'Pass/Fail'
    requisites_note TEXT, -- For "permission of instructor", etc.

    -- Search capabilities
    embedding vector(1536),
    search_vector tsvector,

    -- Metadata
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(department_id, course_number)
);

-- Prerequisite expression system for complex nested requirements
-- Uses tree structure to represent nested AND/OR logic
CREATE TABLE prerequisite_expressions (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    expression_type VARCHAR(20) NOT NULL, -- 'AND', 'OR', 'COURSE'
    parent_id INTEGER REFERENCES prerequisite_expressions(id) ON DELETE CASCADE,
    course_requirement_id INTEGER REFERENCES courses(id) ON DELETE CASCADE, -- Only for 'COURSE' type
    minimum_grade VARCHAR(5), -- 'C', 'C+', 'B-', etc.
    is_corequisite BOOLEAN DEFAULT FALSE,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),

    -- Ensure course_requirement_id is only set for COURSE type
    CONSTRAINT check_course_type CHECK (
        (expression_type = 'COURSE' AND course_requirement_id IS NOT NULL) OR
        (expression_type != 'COURSE' AND course_requirement_id IS NULL)
    )
);

-- ============================================================================
-- PROGRAMS SYSTEM
-- ============================================================================

-- Programs table (majors, minors, etc.)
CREATE TABLE programs (
    id SERIAL PRIMARY KEY,
    program_id VARCHAR(100) UNIQUE NOT NULL,
    name TEXT NOT NULL,
    program_type VARCHAR(20) NOT NULL, -- 'Major', 'Minor'
    degree_type VARCHAR(10), -- 'B.A.', 'B.S.', 'B.S.P.H.', NULL for minors
    description TEXT,
    total_credit_hours INTEGER,
    total_hours INTEGER, -- For backward compatibility with existing API
    catalog_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),

    -- Ensure degree_type is only set for majors
    CONSTRAINT check_degree_type CHECK (
        (program_type = 'Major' AND degree_type IS NOT NULL) OR
        (program_type != 'Major' AND degree_type IS NULL)
    )
);

-- Program sections (Gateway, Core, Additional Requirements, etc.)
CREATE TABLE program_sections (
    id SERIAL PRIMARY KEY,
    program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
    section_name VARCHAR(100) NOT NULL, -- 'Gateway Requirements', 'Core Requirements'
    description TEXT,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(program_id, section_name)
);

-- Program requirements within sections
CREATE TABLE program_requirements (
    id SERIAL PRIMARY KEY,
    section_id INTEGER NOT NULL REFERENCES program_sections(id) ON DELETE CASCADE,
    requirement_name VARCHAR(200), -- Optional descriptive name
    requirement_type VARCHAR(50) NOT NULL, -- 'specific_courses', 'choose_from_list', 'level_requirement', 'credit_hours'

    -- For specific course requirements
    courses_required INTEGER, -- Number of courses needed (for choose_from_list)
    credits_required INTEGER, -- Credit hours needed

    -- For level-based requirements
    level_minimum INTEGER, -- Minimum course level (e.g., 400 for "400 level or above")
    level_maximum INTEGER, -- Maximum course level (optional)
    department_restriction INTEGER REFERENCES departments(id), -- Restrict to specific department

    -- Selection rules and notes
    selection_notes TEXT, -- Human-readable description
    other_restrictions TEXT, -- Additional restrictions

    -- Metadata
    display_order INTEGER DEFAULT 0,
    is_required BOOLEAN DEFAULT TRUE, -- FALSE for elective groups
    created_at TIMESTAMP DEFAULT NOW()
);

-- Specific courses that can fulfill a requirement
CREATE TABLE program_requirement_courses (
    id SERIAL PRIMARY KEY,
    requirement_id INTEGER NOT NULL REFERENCES program_requirements(id) ON DELETE CASCADE,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    is_specifically_required BOOLEAN DEFAULT FALSE, -- TRUE for "must take", FALSE for "can choose from"
    notes TEXT,
    created_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(requirement_id, course_id)
);

-- ============================================================================
-- GENERAL EDUCATION SYSTEM
-- ============================================================================

-- General Education requirements
CREATE TABLE gen_ed_categories (
    id SERIAL PRIMARY KEY,
    category_code VARCHAR(20) UNIQUE NOT NULL, -- 'FY-SEMINAR', 'FC-PAST', etc.
    category_name TEXT NOT NULL,
    description TEXT,
    credit_hours_required INTEGER DEFAULT 3,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Courses that fulfill gen ed requirements
CREATE TABLE course_gen_ed_fulfillments (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    gen_ed_category_id INTEGER NOT NULL REFERENCES gen_ed_categories(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(course_id, gen_ed_category_id)
);

-- ============================================================================
-- STUDENT SYSTEM (for future planning features)
-- ============================================================================

-- Students table
CREATE TABLE students (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    first_name TEXT,
    last_name TEXT,
    graduation_year INTEGER,
    admission_semester VARCHAR(20), -- 'Fall 2023'
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Student declared programs (many-to-many)
CREATE TABLE student_programs (
    id SERIAL PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    program_id INTEGER NOT NULL REFERENCES programs(id),
    declared_date DATE DEFAULT CURRENT_DATE,
    is_primary BOOLEAN DEFAULT FALSE, -- Primary major
    status VARCHAR(20) DEFAULT 'active', -- 'active', 'completed', 'dropped'
    created_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(student_id, program_id)
);

-- Student course history and plans
CREATE TABLE student_courses (
    id SERIAL PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id INTEGER NOT NULL REFERENCES courses(id),
    semester VARCHAR(20) NOT NULL, -- 'Fall 2024', 'Spring 2025'
    status VARCHAR(20) DEFAULT 'planned', -- 'planned', 'enrolled', 'completed', 'dropped'
    grade VARCHAR(5), -- 'A', 'B+', 'C-', 'P', 'F', etc.
    credits_earned DECIMAL(3,1),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),

    UNIQUE(student_id, course_id, semester)
);

-- ============================================================================
-- INDEXES FOR PERFORMANCE
-- ============================================================================

-- Course indexes
CREATE INDEX idx_courses_department ON courses(department_id);
CREATE INDEX idx_courses_course_id ON courses(course_id);
CREATE INDEX idx_courses_number ON courses(course_number);
CREATE INDEX idx_courses_search ON courses USING GIN(search_vector);
CREATE INDEX idx_courses_embedding ON courses USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX idx_courses_active ON courses(is_active) WHERE is_active = TRUE;

-- Prerequisite indexes
CREATE INDEX idx_prereq_course ON prerequisite_expressions(course_id);
CREATE INDEX idx_prereq_parent ON prerequisite_expressions(parent_id);
CREATE INDEX idx_prereq_type ON prerequisite_expressions(expression_type);

-- Program indexes
CREATE INDEX idx_programs_type ON programs(program_type);
CREATE INDEX idx_programs_active ON programs(is_active) WHERE is_active = TRUE;
CREATE INDEX idx_program_sections_program ON program_sections(program_id);
CREATE INDEX idx_program_requirements_section ON program_requirements(section_id);
CREATE INDEX idx_program_req_courses_req ON program_requirement_courses(requirement_id);
CREATE INDEX idx_program_req_courses_course ON program_requirement_courses(course_id);

-- Gen Ed indexes
CREATE INDEX idx_gen_ed_fulfillments_course ON course_gen_ed_fulfillments(course_id);
CREATE INDEX idx_gen_ed_fulfillments_category ON course_gen_ed_fulfillments(gen_ed_category_id);

-- Student indexes
CREATE INDEX idx_student_programs_student ON student_programs(student_id);
CREATE INDEX idx_student_programs_program ON student_programs(program_id);
CREATE INDEX idx_student_courses_student ON student_courses(student_id);
CREATE INDEX idx_student_courses_semester ON student_courses(semester);
CREATE INDEX idx_student_courses_status ON student_courses(status);

-- ============================================================================
-- TRIGGERS AND FUNCTIONS
-- ============================================================================

-- Function to update course_id when department or number changes
CREATE OR REPLACE FUNCTION update_course_id()
RETURNS TRIGGER AS $$
BEGIN
    NEW.course_id := (SELECT code FROM departments WHERE id = NEW.department_id) || ' ' || NEW.course_number;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to automatically update course_id
CREATE TRIGGER trigger_update_course_id
    BEFORE INSERT OR UPDATE ON courses
    FOR EACH ROW
    EXECUTE FUNCTION update_course_id();

-- Function to update search vector for courses
CREATE OR REPLACE FUNCTION update_course_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector :=
        setweight(to_tsvector('english', COALESCE(NEW.course_id, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.name, '')), 'B') ||
        setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'C');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for search vector updates
CREATE TRIGGER trigger_update_course_search_vector
    BEFORE INSERT OR UPDATE ON courses
    FOR EACH ROW
    EXECUTE FUNCTION update_course_search_vector();

-- Function to update updated_at timestamps
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at triggers to relevant tables
CREATE TRIGGER trigger_courses_updated_at
    BEFORE UPDATE ON courses
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trigger_programs_updated_at
    BEFORE UPDATE ON programs
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trigger_students_updated_at
    BEFORE UPDATE ON students
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trigger_student_courses_updated_at
    BEFORE UPDATE ON student_courses
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

-- ============================================================================
-- HELPER VIEWS
-- ============================================================================

-- View for course details with department info
CREATE OR REPLACE VIEW v_course_details AS
SELECT
    c.*,
    d.code as department_code,
    d.name as department_name
FROM courses c
JOIN departments d ON c.department_id = d.id
WHERE c.is_active = TRUE;

-- View for program details with requirement counts
CREATE OR REPLACE VIEW v_program_summary AS
SELECT
    p.*,
    COUNT(DISTINCT ps.id) as section_count,
    COUNT(DISTINCT pr.id) as requirement_count,
    COUNT(DISTINCT prc.course_id) as total_courses
FROM programs p
LEFT JOIN program_sections ps ON p.id = ps.program_id
LEFT JOIN program_requirements pr ON ps.id = pr.section_id
LEFT JOIN program_requirement_courses prc ON pr.id = prc.requirement_id
WHERE p.is_active = TRUE
GROUP BY p.id;

-- View for prerequisite tree structure (flattened)
CREATE OR REPLACE VIEW v_course_prerequisites AS
WITH RECURSIVE prereq_tree AS (
    -- Base case: root prerequisite expressions
    SELECT
        pe.id,
        pe.course_id,
        pe.expression_type,
        pe.parent_id,
        pe.course_requirement_id,
        pe.minimum_grade,
        pe.is_corequisite,
        pe.display_order,
        0 as depth,
        ARRAY[pe.id] as path
    FROM prerequisite_expressions pe
    WHERE pe.parent_id IS NULL

    UNION ALL

    -- Recursive case: child expressions
    SELECT
        pe.id,
        pe.course_id,
        pe.expression_type,
        pe.parent_id,
        pe.course_requirement_id,
        pe.minimum_grade,
        pe.is_corequisite,
        pe.display_order,
        pt.depth + 1,
        pt.path || pe.id
    FROM prerequisite_expressions pe
    JOIN prereq_tree pt ON pe.parent_id = pt.id
)
SELECT
    pt.*,
    c_main.course_id as course_name,
    c_req.course_id as required_course_name,
    c_req.name as required_course_title
FROM prereq_tree pt
JOIN courses c_main ON pt.course_id = c_main.id
LEFT JOIN courses c_req ON pt.course_requirement_id = c_req.id;

-- ============================================================================
-- VALIDATION FUNCTIONS
-- ============================================================================

-- Function to check if prerequisite requirements are met
CREATE OR REPLACE FUNCTION check_prerequisites_met(
    p_student_id UUID,
    p_course_id INTEGER,
    p_planned_semester VARCHAR(20) DEFAULT NULL
) RETURNS BOOLEAN AS $$
DECLARE
    expr_record RECORD;
    is_satisfied BOOLEAN;
BEGIN
    -- Check each root prerequisite expression for the course
    FOR expr_record IN
        SELECT * FROM prerequisite_expressions
        WHERE course_id = p_course_id AND parent_id IS NULL AND NOT is_corequisite
    LOOP
        -- Evaluate this expression tree
        SELECT evaluate_prerequisite_expression(expr_record.id, p_student_id, p_planned_semester) INTO is_satisfied;

        -- If any root expression is not satisfied, prerequisites are not met
        IF NOT is_satisfied THEN
            RETURN FALSE;
        END IF;
    END LOOP;

    -- If we get here, all prerequisite expressions are satisfied
    RETURN TRUE;
END;
$$ LANGUAGE plpgsql;

-- Function to recursively evaluate prerequisite expressions
CREATE OR REPLACE FUNCTION evaluate_prerequisite_expression(
    p_expression_id INTEGER,
    p_student_id UUID,
    p_planned_semester VARCHAR(20) DEFAULT NULL
) RETURNS BOOLEAN AS $$
DECLARE
    expr RECORD;
    child_result BOOLEAN;
    has_satisfied_child BOOLEAN := FALSE;
    all_children_satisfied BOOLEAN := TRUE;
BEGIN
    -- Get the expression details
    SELECT * INTO expr FROM prerequisite_expressions WHERE id = p_expression_id;

    IF expr.expression_type = 'COURSE' THEN
        -- Base case: check if student has completed this specific course
        RETURN EXISTS(
            SELECT 1 FROM student_courses sc
            WHERE sc.student_id = p_student_id
            AND sc.course_id = expr.course_requirement_id
            AND sc.status = 'completed'
            AND (expr.minimum_grade IS NULL OR sc.grade >= expr.minimum_grade)
        );

    ELSIF expr.expression_type = 'OR' THEN
        -- OR logic: at least one child must be satisfied
        FOR child_result IN
            SELECT evaluate_prerequisite_expression(pe.id, p_student_id, p_planned_semester)
            FROM prerequisite_expressions pe
            WHERE pe.parent_id = p_expression_id
            ORDER BY pe.display_order
        LOOP
            IF child_result THEN
                RETURN TRUE;
            END IF;
        END LOOP;
        RETURN FALSE;

    ELSIF expr.expression_type = 'AND' THEN
        -- AND logic: all children must be satisfied
        FOR child_result IN
            SELECT evaluate_prerequisite_expression(pe.id, p_student_id, p_planned_semester)
            FROM prerequisite_expressions pe
            WHERE pe.parent_id = p_expression_id
            ORDER BY pe.display_order
        LOOP
            IF NOT child_result THEN
                RETURN FALSE;
            END IF;
        END LOOP;
        RETURN TRUE;
    END IF;

    -- Default: return false for unknown expression types
    RETURN FALSE;
END;
$$ LANGUAGE plpgsql;

-- Function to check program completion status
CREATE OR REPLACE FUNCTION check_program_completion(
    p_student_id UUID,
    p_program_id INTEGER
) RETURNS JSON AS $$
DECLARE
    completion_status JSON;
    section_record RECORD;
    requirement_record RECORD;
    section_status JSON;
    requirement_status JSON;
    sections_json JSON[] := ARRAY[]::JSON[];
BEGIN
    -- Check each section of the program
    FOR section_record IN
        SELECT * FROM program_sections
        WHERE program_id = p_program_id
        ORDER BY display_order
    LOOP
        -- Check each requirement in this section
        SELECT json_agg(
            json_build_object(
                'requirement_id', pr.id,
                'requirement_name', COALESCE(pr.requirement_name, 'Requirement ' || pr.id),
                'requirement_type', pr.requirement_type,
                'credits_required', pr.credits_required,
                'courses_required', pr.courses_required,
                'is_completed', check_requirement_completion(p_student_id, pr.id)
            )
        ) INTO requirement_status
        FROM program_requirements pr
        WHERE pr.section_id = section_record.id;

        section_status := json_build_object(
            'section_id', section_record.id,
            'section_name', section_record.section_name,
            'requirements', COALESCE(requirement_status, '[]'::json)
        );

        sections_json := sections_json || section_status;
    END LOOP;

    completion_status := json_build_object(
        'program_id', p_program_id,
        'student_id', p_student_id,
        'sections', array_to_json(sections_json)
    );

    RETURN completion_status;
END;
$$ LANGUAGE plpgsql;

-- Function to check individual requirement completion
CREATE OR REPLACE FUNCTION check_requirement_completion(
    p_student_id UUID,
    p_requirement_id INTEGER
) RETURNS BOOLEAN AS $$
DECLARE
    req RECORD;
    completed_count INTEGER;
    completed_credits DECIMAL;
BEGIN
    -- Get requirement details
    SELECT * INTO req FROM program_requirements WHERE id = p_requirement_id;

    IF req.requirement_type = 'specific_courses' THEN
        -- Check if all specifically required courses are completed
        RETURN NOT EXISTS(
            SELECT 1 FROM program_requirement_courses prc
            WHERE prc.requirement_id = p_requirement_id
            AND prc.is_specifically_required = TRUE
            AND NOT EXISTS(
                SELECT 1 FROM student_courses sc
                WHERE sc.student_id = p_student_id
                AND sc.course_id = prc.course_id
                AND sc.status = 'completed'
                AND sc.grade NOT IN ('F', 'FA', 'AB')
            )
        );

    ELSIF req.requirement_type = 'choose_from_list' THEN
        -- Count completed courses from the options
        SELECT COUNT(*) INTO completed_count
        FROM student_courses sc
        JOIN program_requirement_courses prc ON sc.course_id = prc.course_id
        WHERE sc.student_id = p_student_id
        AND prc.requirement_id = p_requirement_id
        AND sc.status = 'completed'
        AND sc.grade NOT IN ('F', 'FA', 'AB');

        RETURN completed_count >= COALESCE(req.courses_required, 1);

    ELSIF req.requirement_type = 'level_requirement' THEN
        -- Count courses at the required level from the specified department
        SELECT COUNT(*) INTO completed_count
        FROM student_courses sc
        JOIN courses c ON sc.course_id = c.id
        WHERE sc.student_id = p_student_id
        AND sc.status = 'completed'
        AND sc.grade NOT IN ('F', 'FA', 'AB')
        AND (req.department_restriction IS NULL OR c.department_id = req.department_restriction)
        AND CAST(REGEXP_REPLACE(c.course_number, '[^0-9]', '', 'g') AS INTEGER) >= req.level_minimum
        AND (req.level_maximum IS NULL OR CAST(REGEXP_REPLACE(c.course_number, '[^0-9]', '', 'g') AS INTEGER) <= req.level_maximum);

        RETURN completed_count >= COALESCE(req.courses_required, 1);

    ELSIF req.requirement_type = 'credit_hours' THEN
        -- Sum up credit hours from applicable courses
        SELECT COALESCE(SUM(sc.credits_earned), 0) INTO completed_credits
        FROM student_courses sc
        JOIN program_requirement_courses prc ON sc.course_id = prc.course_id
        WHERE sc.student_id = p_student_id
        AND prc.requirement_id = p_requirement_id
        AND sc.status = 'completed'
        AND sc.grade NOT IN ('F', 'FA', 'AB');

        RETURN completed_credits >= COALESCE(req.credits_required, 0);
    END IF;

    -- Default: return false for unknown requirement types
    RETURN FALSE;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SAMPLE DATA STRUCTURE COMMENTS
-- ============================================================================

/*
Example prerequisite structure for complex requirement:
(COMP 110 OR COMP 120) AND (COMP 130 OR (COMP 140 AND COMP 150))

This would be represented as:
1. Root AND expression (parent_id = NULL)
   2. Child OR expression (parent_id = 1) - for (COMP 110 OR COMP 120)
      3. COURSE expression for COMP 110 (parent_id = 2)
      4. COURSE expression for COMP 120 (parent_id = 2)
   5. Child OR expression (parent_id = 1) - for (COMP 130 OR (COMP 140 AND COMP 150))
      6. COURSE expression for COMP 130 (parent_id = 5)
      7. Child AND expression (parent_id = 5) - for (COMP 140 AND COMP 150)
         8. COURSE expression for COMP 140 (parent_id = 7)
         9. COURSE expression for COMP 150 (parent_id = 7)

Example program requirement:
"Pick 2 courses from the following list" would be:
- requirement_type = 'choose_from_list'
- courses_required = 2
- program_requirement_courses entries for each option with is_specifically_required = FALSE

"Take exactly COMP 110, COMP 130, and COMP 210" would be:
- requirement_type = 'specific_courses'
- program_requirement_courses entries with is_specifically_required = TRUE

"4 additional courses at the 400 level or above in COMP" would be:
- requirement_type = 'level_requirement'
- courses_required = 4
- level_minimum = 400
- department_restriction = (COMP department ID)
*/