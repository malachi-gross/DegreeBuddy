// Admin API functions for managing courses and programs
import axios from 'axios';
import { AdminCourse, AdminProgram, CourseFormData, ProgramFormData, AdminActivity, ActivityFilters, ActivityResponse, ActivityStats } from '@/types/admin';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const adminApi = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Error handling helper
const handleApiError = (error: any): never => {
  if (error.response) {
    // Handle different HTTP status codes with specific messages
    const status = error.response.status;
    const detail = error.response.data?.detail || 'An error occurred';

    switch (status) {
      case 409:
        // Conflict - usually duplicate resource
        throw new Error(detail);
      case 400:
        // Bad request - validation error
        throw new Error(detail);
      case 404:
        // Not found
        throw new Error('Resource not found');
      case 500:
        // Server error
        throw new Error(detail || 'Server error occurred. Please try again.');
      default:
        throw new Error(detail);
    }
  }

  // Network or other errors
  if (error.code === 'ECONNABORTED') {
    throw new Error('Request timed out. Please try again.');
  }

  throw new Error(error.message || 'Network error. Please check your connection and try again.');
};

// Department Management
export const adminDepartmentApi = {
  getAll: async () => {
    try {
      const { data } = await adminApi.get('/api/admin/departments');
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  create: async (department: { code: string; name: string; description?: string }) => {
    try {
      const { data } = await adminApi.post('/api/admin/departments', department);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },
};

// Course Management
export const adminCourseApi = {
  getAll: async (params?: {
    department?: string;
    is_active?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    try {
      const { data } = await adminApi.get('/api/admin/courses', { params });

      // Transform backend response to match AdminCourse interface
      return data.map((course: any): AdminCourse => ({
        id: course.course_id,
        department: course.department_code,
        courseNumber: course.course_number,
        courseName: course.name,
        courseDescription: course.description || '',
        credits: parseInt(course.credits) || 0,
        gradingStatus: course.grading_status as 'Letter Grade' | 'Pass/Fail',
        genEdFulfillments: course.gen_ed_fulfillments || [],
        requisites: course.requisites || [],
        isActive: course.is_active,
        sameAsCourseId: course.same_as_course_id,
        repeatCreditLimit: course.repeat_credit_limit,
        createdAt: course.created_at,
        updatedAt: course.updated_at,
      }));
    } catch (error) {
      handleApiError(error);
    }
  },

  getById: async (courseId: string): Promise<AdminCourse> => {
    try {
      const { data } = await adminApi.get(`/api/admin/courses/${encodeURIComponent(courseId)}`);

      return {
        id: data.course_id,
        department: data.department_code,
        courseNumber: data.course_number,
        courseName: data.name,
        courseDescription: data.description || '',
        credits: parseInt(data.credits) || 0,
        gradingStatus: data.grading_status as 'Letter Grade' | 'Pass/Fail',
        genEdFulfillments: data.gen_ed_fulfillments || [],
        requisites: data.requisites || [],
        isActive: data.is_active,
        sameAsCourseId: data.same_as_course_id,
        repeatCreditLimit: data.repeat_credit_limit,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    } catch (error) {
      return handleApiError(error);
    }
  },

  create: async (courseData: CourseFormData) => {
    try {
      // Transform frontend data to backend format
      const backendData = {
        department: courseData.department,
        course_number: courseData.courseNumber,
        name: courseData.courseName,
        description: courseData.courseDescription,
        credits: courseData.credits.toString(),
        grading_status: courseData.gradingStatus,
        gen_ed_fulfillments: courseData.genEdFulfillments,
        requisites: courseData.requisites || null,
        same_as_course_id: courseData.sameAsCourseId || null,
        repeat_credit_limit: courseData.repeatCreditLimit ?? null,
      };

      const { data } = await adminApi.post('/api/admin/courses', backendData);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  update: async (courseId: string, updates: Partial<CourseFormData>) => {
    try {
      // Transform frontend updates to backend format
      const backendUpdates: any = {};

      if (updates.courseName !== undefined) backendUpdates.name = updates.courseName;
      if (updates.courseDescription !== undefined) backendUpdates.description = updates.courseDescription;
      if (updates.credits !== undefined) backendUpdates.credits = updates.credits.toString();
      if (updates.gradingStatus !== undefined) backendUpdates.grading_status = updates.gradingStatus;
      if (updates.genEdFulfillments !== undefined) backendUpdates.gen_ed_fulfillments = updates.genEdFulfillments;
      if (updates.requisites !== undefined) backendUpdates.requisites = updates.requisites || null;
      if (updates.sameAsCourseId !== undefined) backendUpdates.same_as_course_id = updates.sameAsCourseId || null;
      if (updates.repeatCreditLimit !== undefined) backendUpdates.repeat_credit_limit = updates.repeatCreditLimit ?? null;

      const { data } = await adminApi.put(`/api/admin/courses/${encodeURIComponent(courseId)}`, backendUpdates);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  delete: async (courseId: string) => {
    try {
      const { data } = await adminApi.delete(`/api/admin/courses/${encodeURIComponent(courseId)}`);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  bulkOperation: async (operation: 'activate' | 'deactivate' | 'delete', courseIds: string[]) => {
    try {
      const { data } = await adminApi.post('/api/admin/courses/bulk', {
        operation,
        ids: courseIds,
      });
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },
};

// Program Management
export const adminProgramApi = {
  getAll: async (params?: {
    program_type?: string;
    is_active?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    try {
      const { data } = await adminApi.get('/api/admin/programs', { params });

      // Transform backend response to match AdminProgram interface
      return data.map((program: any): AdminProgram => ({
        id: program.program_id,
        programName: program.name,
        programType: program.program_type as 'Major' | 'Minor',
        degreeType: program.degree_type as 'B.A.' | 'B.S.' | null,
        description: program.description || '',
        totalCreditsRequired: program.total_credit_hours || program.total_hours || 0,
        requirements: program.requirements || [],
        isActive: program.is_active,
        createdAt: program.created_at,
        updatedAt: program.updated_at,
      }));
    } catch (error) {
      handleApiError(error);
    }
  },

  getById: async (programId: string): Promise<AdminProgram> => {
    try {
      const { data } = await adminApi.get(`/api/admin/programs/${programId}`);

      return {
        id: data.program_id,
        programName: data.name,
        programType: data.program_type as 'Major' | 'Minor',
        degreeType: data.degree_type as 'B.A.' | 'B.S.' | null,
        description: data.description || '',
        totalCreditsRequired: data.total_credit_hours || data.total_hours || 0,
        requirements: data.requirements || [],
        isActive: data.is_active,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    } catch (error) {
      return handleApiError(error);
    }
  },

  create: async (programData: ProgramFormData) => {
    try {
      // Transform frontend data to backend format
      const backendData = {
        program_name: programData.programName,
        program_type: programData.programType,
        degree_type: programData.degreeType,
        description: programData.description,
        total_credits_required: programData.totalCreditsRequired,
        requirements: programData.requirements,
      };

      const { data } = await adminApi.post('/api/admin/programs', backendData);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  update: async (programId: string, updates: Partial<ProgramFormData>) => {
    try {
      // Transform frontend updates to backend format
      const backendUpdates: any = {};

      if (updates.programName !== undefined) backendUpdates.program_name = updates.programName;
      if (updates.programType !== undefined) backendUpdates.program_type = updates.programType;
      if (updates.degreeType !== undefined) backendUpdates.degree_type = updates.degreeType;
      if (updates.description !== undefined) backendUpdates.description = updates.description;
      if (updates.totalCreditsRequired !== undefined) backendUpdates.total_credits_required = updates.totalCreditsRequired;
      if (updates.requirements !== undefined) backendUpdates.requirements = updates.requirements;

      const { data } = await adminApi.put(`/api/admin/programs/${programId}`, backendUpdates);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  delete: async (programId: string) => {
    try {
      const { data } = await adminApi.delete(`/api/admin/programs/${programId}`);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },

  bulkOperation: async (operation: 'activate' | 'deactivate' | 'delete', programIds: string[]) => {
    try {
      const { data } = await adminApi.post('/api/admin/programs/bulk', {
        operation,
        ids: programIds,
      });
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },
};

// Statistics and reporting
export const adminStatsApi = {
  getCourseStats: async () => {
    try {
      const allCourses = await adminCourseApi.getAll();
      const activeCourses = allCourses.filter((c: AdminCourse) => c.isActive);
      const inactiveCourses = allCourses.filter((c: AdminCourse) => !c.isActive);
      const departments = new Set(allCourses.map((c: AdminCourse) => c.department));

      return {
        total: allCourses.length,
        active: activeCourses.length,
        inactive: inactiveCourses.length,
        departments: departments.size,
      };
    } catch (error) {
      handleApiError(error);
    }
  },

  getProgramStats: async () => {
    try {
      const allPrograms = await adminProgramApi.getAll();
      const activePrograms = allPrograms.filter((p: AdminProgram) => p.isActive);
      const inactivePrograms = allPrograms.filter((p: AdminProgram) => !p.isActive);
      const majors = allPrograms.filter((p: AdminProgram) => p.programType === 'Major');
      const minors = allPrograms.filter((p: AdminProgram) => p.programType === 'Minor');

      return {
        total: allPrograms.length,
        active: activePrograms.length,
        inactive: inactivePrograms.length,
        majors: majors.length,
        minors: minors.length,
      };
    } catch (error) {
      handleApiError(error);
    }
  },
};

// Activity Tracking API
export const adminActivityApi = {
  getActivities: async (filters: ActivityFilters = {}): Promise<ActivityResponse> => {
    try {
      const params = new URLSearchParams();

      if (filters.resource_type) params.append('resource_type', filters.resource_type);
      if (filters.action_type) params.append('action_type', filters.action_type);
      if (filters.user_id) params.append('user_id', filters.user_id);
      if (filters.days_back) params.append('days_back', filters.days_back.toString());
      if (filters.limit) params.append('limit', filters.limit.toString());
      if (filters.offset) params.append('offset', filters.offset.toString());

      const { data } = await adminApi.get(`/api/admin/activities?${params.toString()}`);
      return data;
    } catch (error) {
      return handleApiError(error);
    }
  },

  getRecentActivities: async (limit: number = 10): Promise<AdminActivity[]> => {
    try {
      const { data } = await adminApi.get(`/api/admin/activities/recent?limit=${limit}`);
      return data;
    } catch (error) {
      return handleApiError(error);
    }
  },

  getActivityStats: async (days_back: number = 30): Promise<ActivityStats> => {
    try {
      const { data } = await adminApi.get(`/api/admin/activities/stats?days_back=${days_back}`);
      return data;
    } catch (error) {
      return handleApiError(error);
    }
  },

  cleanupOldActivities: async (days_old: number = 30) => {
    try {
      const { data } = await adminApi.post(`/api/admin/activities/cleanup?days_old=${days_old}`);
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },
};

// Analytics API
export const adminAnalyticsApi = {
  getCatalogTransferStats: async () => {
    try {
      const { data } = await adminApi.get('/api/admin/analytics/catalog-transfer');
      return data;
    } catch (error) {
      handleApiError(error);
    }
  },
};