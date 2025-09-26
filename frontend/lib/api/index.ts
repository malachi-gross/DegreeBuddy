// API exports for admin functionality
export { CourseAPI } from './courses';
export { ProgramAPI } from './programs';

// Re-export types for convenience
export type {
  AdminCourse,
  AdminProgram,
  CourseFormData,
  ProgramFormData,
  CourseSearchFilters,
  ProgramSearchFilters,
  ApiResponse,
  PaginatedResponse
} from '../../types/admin';