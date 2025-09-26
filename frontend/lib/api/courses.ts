import type { AdminCourse, CourseFormData, CourseSearchFilters, ApiResponse, PaginatedResponse } from '../../types/admin';

// Mock course data storage
let mockCourses: AdminCourse[] = [
  {
    id: 'comp-110',
    department: 'COMP',
    courseNumber: '110',
    courseName: 'Introduction to Programming',
    courseDescription: 'An introduction to programming with Python. Covers basic programming concepts, data structures, and algorithmic thinking.',
    credits: 3,
    gradingStatus: 'Letter Grade',
    genEdFulfillments: ['FC-QUANT'],
    requisites: [],
    isActive: true,
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  },
  {
    id: 'comp-210',
    department: 'COMP',
    courseNumber: '210',
    courseName: 'Data Structures and Analysis',
    courseDescription: 'Data structures including lists, trees, hash tables, and graphs. Algorithm analysis and complexity.',
    credits: 3,
    gradingStatus: 'Letter Grade',
    genEdFulfillments: [],
    requisites: [
      {
        id: 'prereq-1',
        requisiteType: 'prerequisite',
        expression: {
          id: 'expr-1',
          type: 'course',
          course: {
            id: 'comp-110',
            department: 'COMP',
            number: '110',
            name: 'Introduction to Programming'
          }
        }
      }
    ],
    isActive: true,
    createdAt: '2024-01-10T10:00:00Z',
    updatedAt: '2024-01-20T10:00:00Z'
  },
  {
    id: 'math-231',
    department: 'MATH',
    courseNumber: '231',
    courseName: 'Calculus I',
    courseDescription: 'Differential and integral calculus of functions of one variable. Applications to physics and engineering.',
    credits: 4,
    gradingStatus: 'Letter Grade',
    genEdFulfillments: ['FC-QUANT'],
    requisites: [],
    isActive: true,
    createdAt: '2024-01-05T10:00:00Z',
    updatedAt: '2024-01-05T10:00:00Z'
  },
  {
    id: 'engl-105',
    department: 'ENGL',
    courseNumber: '105',
    courseName: 'Composition and Rhetoric',
    courseDescription: 'Introduction to college writing. Development of critical reading and writing skills.',
    credits: 3,
    gradingStatus: 'Letter Grade',
    genEdFulfillments: ['FY-WRITING'],
    requisites: [],
    isActive: false,
    createdAt: '2024-01-01T10:00:00Z',
    updatedAt: '2024-01-25T10:00:00Z'
  }
];

// Utility functions
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const generateId = () => {
  return Math.random().toString(36).substr(2, 9);
};

// Course API functions
export const CourseAPI = {
  // Get all courses with optional filtering and pagination
  async getCourses(
    filters?: CourseSearchFilters,
    page = 1,
    pageSize = 50
  ): Promise<ApiResponse<PaginatedResponse<AdminCourse>>> {
    await delay(300); // Simulate network delay

    try {
      let filtered = [...mockCourses];

      // Apply filters
      if (filters) {
        if (filters.department) {
          filtered = filtered.filter(course => course.department === filters.department);
        }
        if (filters.level) {
          filtered = filtered.filter(course => {
            const courseLevel = parseInt(course.courseNumber);
            return courseLevel >= filters.level! && courseLevel < filters.level! + 100;
          });
        }
        if (filters.credits) {
          filtered = filtered.filter(course => course.credits === filters.credits);
        }
        if (filters.gradingStatus) {
          filtered = filtered.filter(course => course.gradingStatus === filters.gradingStatus);
        }
        if (filters.genEd) {
          filtered = filtered.filter(course => course.genEdFulfillments.includes(filters.genEd!));
        }
      }

      // Apply pagination
      const startIndex = (page - 1) * pageSize;
      const endIndex = startIndex + pageSize;
      const items = filtered.slice(startIndex, endIndex);

      return {
        success: true,
        data: {
          items,
          total: filtered.length,
          page,
          pageSize,
          totalPages: Math.ceil(filtered.length / pageSize)
        }
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to fetch courses'
      };
    }
  },

  // Get a single course by ID
  async getCourse(id: string): Promise<ApiResponse<AdminCourse>> {
    await delay(200);

    try {
      const course = mockCourses.find(c => c.id === id);

      if (!course) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      return {
        success: true,
        data: course
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to fetch course'
      };
    }
  },

  // Create a new course
  async createCourse(courseData: CourseFormData): Promise<ApiResponse<AdminCourse>> {
    await delay(500);

    try {
      // Check for duplicate course code
      const existingCourse = mockCourses.find(
        c => c.department === courseData.department && c.courseNumber === courseData.courseNumber
      );

      if (existingCourse) {
        return {
          success: false,
          error: 'A course with this department and number already exists'
        };
      }

      const newCourse: AdminCourse = {
        id: generateId(),
        department: courseData.department.toUpperCase(),
        courseNumber: courseData.courseNumber,
        courseName: courseData.courseName,
        courseDescription: courseData.courseDescription,
        credits: courseData.credits,
        gradingStatus: courseData.gradingStatus,
        genEdFulfillments: courseData.genEdFulfillments,
        requisites: courseData.requisites,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      mockCourses.push(newCourse);

      return {
        success: true,
        data: newCourse,
        message: 'Course created successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to create course'
      };
    }
  },

  // Update an existing course
  async updateCourse(id: string, courseData: CourseFormData): Promise<ApiResponse<AdminCourse>> {
    await delay(500);

    try {
      const courseIndex = mockCourses.findIndex(c => c.id === id);

      if (courseIndex === -1) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      // Check for duplicate course code (excluding current course)
      const existingCourse = mockCourses.find(
        c => c.id !== id && c.department === courseData.department && c.courseNumber === courseData.courseNumber
      );

      if (existingCourse) {
        return {
          success: false,
          error: 'A course with this department and number already exists'
        };
      }

      const updatedCourse: AdminCourse = {
        ...mockCourses[courseIndex],
        department: courseData.department.toUpperCase(),
        courseNumber: courseData.courseNumber,
        courseName: courseData.courseName,
        courseDescription: courseData.courseDescription,
        credits: courseData.credits,
        gradingStatus: courseData.gradingStatus,
        genEdFulfillments: courseData.genEdFulfillments,
        requisites: courseData.requisites,
        updatedAt: new Date().toISOString()
      };

      mockCourses[courseIndex] = updatedCourse;

      return {
        success: true,
        data: updatedCourse,
        message: 'Course updated successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to update course'
      };
    }
  },

  // Delete a course
  async deleteCourse(id: string): Promise<ApiResponse<null>> {
    await delay(300);

    try {
      const courseIndex = mockCourses.findIndex(c => c.id === id);

      if (courseIndex === -1) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      mockCourses.splice(courseIndex, 1);

      return {
        success: true,
        data: null,
        message: 'Course deleted successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to delete course'
      };
    }
  },

  // Bulk operations
  async bulkUpdateCourses(
    courseIds: string[],
    updates: Partial<AdminCourse>
  ): Promise<ApiResponse<AdminCourse[]>> {
    await delay(800);

    try {
      const updatedCourses: AdminCourse[] = [];

      for (const id of courseIds) {
        const courseIndex = mockCourses.findIndex(c => c.id === id);
        if (courseIndex !== -1) {
          mockCourses[courseIndex] = {
            ...mockCourses[courseIndex],
            ...updates,
            updatedAt: new Date().toISOString()
          };
          updatedCourses.push(mockCourses[courseIndex]);
        }
      }

      return {
        success: true,
        data: updatedCourses,
        message: `${updatedCourses.length} course(s) updated successfully`
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to update courses'
      };
    }
  },

  async bulkDeleteCourses(courseIds: string[]): Promise<ApiResponse<null>> {
    await delay(600);

    try {
      const initialCount = mockCourses.length;
      mockCourses = mockCourses.filter(c => !courseIds.includes(c.id!));
      const deletedCount = initialCount - mockCourses.length;

      return {
        success: true,
        data: null,
        message: `${deletedCount} course(s) deleted successfully`
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to delete courses'
      };
    }
  },

  // Search courses
  async searchCourses(query: string, limit = 10): Promise<ApiResponse<AdminCourse[]>> {
    await delay(200);

    try {
      const normalizedQuery = query.toLowerCase();

      const results = mockCourses
        .filter(course =>
          course.department.toLowerCase().includes(normalizedQuery) ||
          course.courseNumber.includes(query) ||
          course.courseName.toLowerCase().includes(normalizedQuery)
        )
        .slice(0, limit);

      return {
        success: true,
        data: results
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to search courses'
      };
    }
  },

  // Get course statistics
  async getCourseStats(): Promise<ApiResponse<{
    total: number;
    active: number;
    inactive: number;
    departments: number;
    averageCredits: number;
    genEdCoverage: Record<string, number>;
  }>> {
    await delay(150);

    try {
      const total = mockCourses.length;
      const active = mockCourses.filter(c => c.isActive).length;
      const inactive = total - active;
      const departments = new Set(mockCourses.map(c => c.department)).size;
      const averageCredits = mockCourses.reduce((sum, c) => sum + c.credits, 0) / total;

      // Gen-ed coverage
      const genEdCoverage: Record<string, number> = {};
      mockCourses.forEach(course => {
        course.genEdFulfillments.forEach(genEd => {
          genEdCoverage[genEd] = (genEdCoverage[genEd] || 0) + 1;
        });
      });

      return {
        success: true,
        data: {
          total,
          active,
          inactive,
          departments,
          averageCredits: Math.round(averageCredits * 100) / 100,
          genEdCoverage
        }
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to get course statistics'
      };
    }
  }
};