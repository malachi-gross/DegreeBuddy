// lib/api.ts
import axios from 'axios';
import { Course, CoursePrerequisites, Department, DepartmentFormData, SearchResult } from '@/types/course';
import { Program, ProgramRequirements } from '@/types/program';
import {
  GenEdCategoryDB,
  GenEdCategoryFormData,
  GenEdCategoriesResponse,
  GenEdCategoriesGroupedResponse
} from '@/types/admin';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const courseApi = {
  // Get a single course
  getCourse: async (courseId: string): Promise<Course> => {
    const { data } = await api.get(`/api/courses/${encodeURIComponent(courseId)}`);
    return data;
  },


  // Search courses
  searchCourses: async (query: string, limit: number = 20, genEdFilter?: string): Promise<SearchResult[]> => {
    const params: any = { q: query, limit };
    if (genEdFilter) {
      params.gen_ed = genEdFilter;
    }
    const { data } = await api.get('/api/courses/search', {
      params,
    });
    return data;
  },


  // Get all departments
  getDepartments: async (): Promise<Department[]> => {
    const { data } = await api.get('/api/departments');
    return data;
  },

  // Get courses by department
  getDepartmentCourses: async (
    deptCode: string,
    filters?: {
      level?: number;
      credits?: number;
      gradingStatus?: string;
      genEd?: string[];
      limit?: number;
    }
  ): Promise<Course[]> => {
    const params: any = {};

    if (filters?.level !== undefined) {
      params.level = filters.level;
    }
    if (filters?.credits !== undefined) {
      params.credits = filters.credits;
    }
    if (filters?.gradingStatus) {
      params.grading_status = filters.gradingStatus;
    }
    if (filters?.genEd && filters.genEd.length > 0) {
      params.gen_ed = filters.genEd.join(',');
    }
    if (filters?.limit !== undefined) {
      params.limit = filters.limit;
    }

    const { data } = await api.get(`/api/departments/${deptCode}/courses`, { params });
    return data;
  },

  // Get courses filtered by gen ed fulfillments
  getCoursesByGenEd: async (genEdFilters: string[], limit: number = 50): Promise<Course[]> => {
    if (genEdFilters.length === 0) return [];

    const params: any = { limit };
    if (genEdFilters.length === 1) {
      params.gen_ed = genEdFilters[0];
    } else {
      params.gen_ed = genEdFilters.join(',');
    }

    const { data } = await api.get('/api/courses/by-gen-ed', { params });
    return data;
  },
};

export const programApi = {
  // Get all programs
  getPrograms: async (programType?: string): Promise<Program[]> => {
    const { data } = await api.get('/api/programs', {
      params: programType ? { program_type: programType } : undefined,
    });
    return data;
  },

  // Get a single program
  getProgram: async (programId: string): Promise<Program> => {
    const { data } = await api.get(`/api/programs/${programId}`);
    return data;
  },
};

export const departmentApi = {
  // Get all departments for admin
  getDepartments: async (): Promise<Department[]> => {
    const { data } = await api.get('/api/admin/departments');
    return data;
  },

  // Get all departments for public use (course filters, etc.)
  getPublicDepartments: async (): Promise<Department[]> => {
    const { data } = await api.get('/api/departments');
    return data;
  },

  // Get a single department
  getDepartment: async (id: number): Promise<Department> => {
    const { data } = await api.get(`/api/admin/departments/${id}`);
    return data;
  },

  // Create a new department
  createDepartment: async (departmentData: DepartmentFormData): Promise<Department> => {
    const { data } = await api.post('/api/admin/departments', departmentData);
    return data;
  },

  // Update an existing department
  updateDepartment: async (id: number, departmentData: DepartmentFormData): Promise<Department> => {
    const { data } = await api.put(`/api/admin/departments/${id}`, departmentData);
    return data;
  },

  // Delete a department
  deleteDepartment: async (id: number): Promise<void> => {
    await api.delete(`/api/admin/departments/${id}`);
  },

  // Search departments by code or name
  searchDepartments: async (query: string): Promise<Department[]> => {
    const departments = await departmentApi.getPublicDepartments();
    if (!query.trim()) return departments;

    const searchTerm = query.toLowerCase();
    return departments.filter(dept =>
      dept.code.toLowerCase().includes(searchTerm) ||
      dept.name?.toLowerCase().includes(searchTerm)
    );
  },
};

export const genEdApi = {
  // Get all gen ed categories
  getCategories: async (includeInactive: boolean = false): Promise<GenEdCategoryDB[]> => {
    const { data } = await api.get('/api/gen-ed/categories', {
      params: { include_inactive: includeInactive },
    });
    return data;
  },

  // Get gen ed categories grouped by category_group
  getCategoriesGrouped: async (includeInactive: boolean = false): Promise<GenEdCategoriesGroupedResponse> => {
    const { data } = await api.get('/api/gen-ed/categories/grouped', {
      params: { include_inactive: includeInactive },
    });
    return data;
  },

  // Get a single gen ed category
  getCategory: async (id: number): Promise<GenEdCategoryDB> => {
    const { data } = await api.get(`/api/gen-ed/categories/${id}`);
    return data;
  },

  // Create a new gen ed category
  createCategory: async (categoryData: GenEdCategoryFormData): Promise<GenEdCategoryDB> => {
    const { data } = await api.post('/api/gen-ed/categories', categoryData);
    return data;
  },

  // Update an existing gen ed category
  updateCategory: async (id: number, categoryData: Partial<GenEdCategoryFormData>): Promise<GenEdCategoryDB> => {
    const { data } = await api.put(`/api/gen-ed/categories/${id}`, categoryData);
    return data;
  },

  // Delete a gen ed category
  deleteCategory: async (id: number): Promise<void> => {
    await api.delete(`/api/gen-ed/categories/${id}`);
  },

  // Toggle active status of a gen ed category
  toggleCategoryStatus: async (id: number): Promise<GenEdCategoryDB> => {
    const { data } = await api.patch(`/api/gen-ed/categories/${id}/toggle-status`);
    return data;
  },

  // Search gen ed categories
  searchCategories: async (query: string, limit: number = 20): Promise<GenEdCategoryDB[]> => {
    const { data } = await api.get('/api/gen-ed/categories/search', {
      params: { q: query, limit },
    });
    return data;
  },

  // Get available category groups
  getCategoryGroups: async (): Promise<string[]> => {
    const { data } = await api.get('/api/gen-ed/category-groups');
    return data;
  },

  // Bulk operations
  bulkUpdateCategories: async (updates: Array<{ id: number; data: Partial<GenEdCategoryFormData> }>): Promise<GenEdCategoryDB[]> => {
    const { data } = await api.post('/api/gen-ed/categories/bulk-update', { updates });
    return data;
  },

  // Reorder categories within a group
  reorderCategories: async (categoryGroup: string, categoryIds: number[]): Promise<void> => {
    await api.post('/api/gen-ed/categories/reorder', {
      category_group: categoryGroup,
      category_ids: categoryIds,
    });
  },
};