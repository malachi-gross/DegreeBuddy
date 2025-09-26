-- Admin Activity Tracking Schema
-- Tracks all admin operations for audit and dashboard display

-- Enable required extensions if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- ACTIVITY TRACKING TABLES
-- ============================================================================

-- Admin activities table for tracking all admin operations
CREATE TABLE admin_activities (
    id SERIAL PRIMARY KEY,

    -- Activity identification
    action_type VARCHAR(50) NOT NULL, -- 'create', 'update', 'delete', 'activate', 'deactivate', 'bulk_operation'
    resource_type VARCHAR(50) NOT NULL, -- 'course', 'program', 'department'
    resource_id VARCHAR(100) NOT NULL, -- The ID of the resource being acted upon
    resource_name TEXT NOT NULL, -- Human-readable name for display

    -- User information (placeholder for now - can be extended with real auth later)
    user_name VARCHAR(255) DEFAULT 'Admin User',
    user_id VARCHAR(100) DEFAULT 'admin',

    -- Activity details
    description TEXT NOT NULL, -- Human-readable description of the action
    details JSONB, -- Additional structured details about the change

    -- Change tracking for updates
    previous_values JSONB, -- Previous state (for updates)
    new_values JSONB, -- New state (for creates/updates)

    -- Metadata
    ip_address INET,
    user_agent TEXT,

    -- Timestamps
    created_at TIMESTAMP DEFAULT NOW(),

    -- Indexes will be created separately
    CONSTRAINT valid_action_type CHECK (action_type IN ('create', 'update', 'delete', 'activate', 'deactivate', 'bulk_operation')),
    CONSTRAINT valid_resource_type CHECK (resource_type IN ('course', 'program', 'department'))
);

-- ============================================================================
-- INDEXES FOR PERFORMANCE
-- ============================================================================

-- Primary indexes for filtering and sorting
CREATE INDEX idx_admin_activities_created_at ON admin_activities(created_at DESC);
CREATE INDEX idx_admin_activities_action_type ON admin_activities(action_type);
CREATE INDEX idx_admin_activities_resource_type ON admin_activities(resource_type);
CREATE INDEX idx_admin_activities_resource_id ON admin_activities(resource_id);
CREATE INDEX idx_admin_activities_user_id ON admin_activities(user_id);

-- Composite indexes for common query patterns
CREATE INDEX idx_admin_activities_type_date ON admin_activities(resource_type, created_at DESC);
CREATE INDEX idx_admin_activities_action_date ON admin_activities(action_type, created_at DESC);
CREATE INDEX idx_admin_activities_resource_lookup ON admin_activities(resource_type, resource_id);

-- JSONB indexes for details queries
CREATE INDEX idx_admin_activities_details ON admin_activities USING GIN(details);
CREATE INDEX idx_admin_activities_previous_values ON admin_activities USING GIN(previous_values);
CREATE INDEX idx_admin_activities_new_values ON admin_activities USING GIN(new_values);

-- ============================================================================
-- HELPER FUNCTIONS
-- ============================================================================

-- Function to log admin activities
CREATE OR REPLACE FUNCTION log_admin_activity(
    p_action_type VARCHAR(50),
    p_resource_type VARCHAR(50),
    p_resource_id VARCHAR(100),
    p_resource_name TEXT,
    p_description TEXT,
    p_user_name VARCHAR(255) DEFAULT 'Admin User',
    p_user_id VARCHAR(100) DEFAULT 'admin',
    p_details JSONB DEFAULT NULL,
    p_previous_values JSONB DEFAULT NULL,
    p_new_values JSONB DEFAULT NULL,
    p_ip_address INET DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL
) RETURNS INTEGER AS $$
DECLARE
    activity_id INTEGER;
BEGIN
    INSERT INTO admin_activities (
        action_type, resource_type, resource_id, resource_name,
        description, user_name, user_id, details,
        previous_values, new_values, ip_address, user_agent
    ) VALUES (
        p_action_type, p_resource_type, p_resource_id, p_resource_name,
        p_description, p_user_name, p_user_id, p_details,
        p_previous_values, p_new_values, p_ip_address, p_user_agent
    ) RETURNING id INTO activity_id;

    RETURN activity_id;
END;
$$ LANGUAGE plpgsql;

-- Function to get recent activities with optional filtering
CREATE OR REPLACE FUNCTION get_recent_activities(
    p_limit INTEGER DEFAULT 10,
    p_resource_type VARCHAR(50) DEFAULT NULL,
    p_action_type VARCHAR(50) DEFAULT NULL,
    p_days_back INTEGER DEFAULT 30
) RETURNS TABLE (
    id INTEGER,
    action_type VARCHAR(50),
    resource_type VARCHAR(50),
    resource_id VARCHAR(100),
    resource_name TEXT,
    description TEXT,
    user_name VARCHAR(255),
    details JSONB,
    created_at TIMESTAMP
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        aa.id, aa.action_type, aa.resource_type, aa.resource_id,
        aa.resource_name, aa.description, aa.user_name, aa.details, aa.created_at
    FROM admin_activities aa
    WHERE
        (p_resource_type IS NULL OR aa.resource_type = p_resource_type)
        AND (p_action_type IS NULL OR aa.action_type = p_action_type)
        AND aa.created_at >= (NOW() - INTERVAL '1 day' * p_days_back)
    ORDER BY aa.created_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Function to get activity statistics
CREATE OR REPLACE FUNCTION get_activity_stats(
    p_days_back INTEGER DEFAULT 30
) RETURNS TABLE (
    total_activities BIGINT,
    courses_created BIGINT,
    courses_updated BIGINT,
    programs_created BIGINT,
    programs_updated BIGINT,
    courses_activated BIGINT,
    courses_deactivated BIGINT,
    programs_activated BIGINT,
    programs_deactivated BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        COUNT(*) as total_activities,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'create') as courses_created,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'update') as courses_updated,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'create') as programs_created,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'update') as programs_updated,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'activate') as courses_activated,
        COUNT(*) FILTER (WHERE resource_type = 'course' AND action_type = 'deactivate') as courses_deactivated,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'activate') as programs_activated,
        COUNT(*) FILTER (WHERE resource_type = 'program' AND action_type = 'deactivate') as programs_deactivated
    FROM admin_activities
    WHERE created_at >= (NOW() - INTERVAL '1 day' * p_days_back);
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- VIEWS FOR COMMON QUERIES
-- ============================================================================

-- View for recent activities with formatted display
CREATE OR REPLACE VIEW v_recent_activities AS
SELECT
    id,
    action_type,
    resource_type,
    resource_id,
    resource_name,
    description,
    user_name,
    details,
    created_at,
    CASE
        WHEN created_at > NOW() - INTERVAL '1 hour' THEN
            EXTRACT(EPOCH FROM (NOW() - created_at))/60 || ' minutes ago'
        WHEN created_at > NOW() - INTERVAL '1 day' THEN
            EXTRACT(EPOCH FROM (NOW() - created_at))/3600 || ' hours ago'
        WHEN created_at > NOW() - INTERVAL '7 days' THEN
            EXTRACT(EPOCH FROM (NOW() - created_at))/86400 || ' days ago'
        ELSE
            TO_CHAR(created_at, 'Mon DD, YYYY')
    END as relative_time,
    CASE
        WHEN resource_type = 'course' THEN
            CASE action_type
                WHEN 'create' THEN 'text-green-600'
                WHEN 'update' THEN 'text-blue-600'
                WHEN 'delete' THEN 'text-red-600'
                WHEN 'activate' THEN 'text-green-600'
                WHEN 'deactivate' THEN 'text-yellow-600'
                ELSE 'text-gray-600'
            END
        WHEN resource_type = 'program' THEN
            CASE action_type
                WHEN 'create' THEN 'text-green-700'
                WHEN 'update' THEN 'text-blue-700'
                WHEN 'delete' THEN 'text-red-700'
                WHEN 'activate' THEN 'text-green-700'
                WHEN 'deactivate' THEN 'text-yellow-700'
                ELSE 'text-gray-700'
            END
        ELSE 'text-gray-600'
    END as display_color
FROM admin_activities
ORDER BY created_at DESC;