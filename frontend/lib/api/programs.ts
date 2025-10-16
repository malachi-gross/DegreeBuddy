import type { AdminProgram, ProgramFormData, ProgramSearchFilters, ApiResponse, PaginatedResponse } from '../../types/admin';

// Mock program data storage
let mockPrograms: AdminProgram[] = [
  {
    id: 'comp-sci-major',
    programName: 'Computer Science',
    programType: 'Major',
    degreeType: 'B.S.',
    description: 'A comprehensive program covering algorithms, software engineering, and systems programming. Prepares students for careers in technology and graduate study.',
    totalCreditsRequired: 120,
    requirements: [],
    isActive: true,
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-02-01T10:00:00Z'
  },
  {
    id: 'math-minor',
    programName: 'Mathematics',
    programType: 'Minor',
    degreeType: null,
    description: 'A minor program providing fundamental mathematical skills and analytical thinking.',
    totalCreditsRequired: 18,
    requirements: [],
    isActive: true,
    createdAt: '2024-01-10T10:00:00Z',
    updatedAt: '2024-01-25T10:00:00Z'
  },
  {
    id: 'old-english',
    programName: 'Old English Literature',
    programType: 'Major',
    degreeType: 'B.A.',
    description: 'Study of English literature from historical periods. This program has been discontinued.',
    totalCreditsRequired: 120,
    requirements: [],
    isActive: false,
    createdAt: '2023-12-01T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z'
  }
];

// Utility functions
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const generateId = () => {
  return Math.random().toString(36).substr(2, 9);
};

// Program API functions
export const ProgramAPI = {
  // Get all programs with optional filtering and pagination
  async getPrograms(
    filters?: ProgramSearchFilters,
    page = 1,
    pageSize = 50
  ): Promise<ApiResponse<PaginatedResponse<AdminProgram>>> {
    await delay(300);

    try {
      let filtered = [...mockPrograms];

      // Apply filters
      if (filters) {
        if (filters.programType) {
          filtered = filtered.filter(program => program.programType === filters.programType);
        }
        if (filters.degreeType) {
          filtered = filtered.filter(program => program.degreeType === filters.degreeType);
        }
        if (filters.minCredits) {
          filtered = filtered.filter(program => program.totalCreditsRequired >= filters.minCredits!);
        }
        if (filters.maxCredits) {
          filtered = filtered.filter(program => program.totalCreditsRequired <= filters.maxCredits!);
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
        error: 'Failed to fetch programs'
      };
    }
  },

  // Get a single program by ID
  async getProgram(id: string): Promise<ApiResponse<AdminProgram>> {
    await delay(200);

    try {
      const program = mockPrograms.find(p => p.id === id);

      if (!program) {
        return {
          success: false,
          error: 'Program not found'
        };
      }

      return {
        success: true,
        data: program
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to fetch program'
      };
    }
  },

  // Create a new program
  async createProgram(programData: ProgramFormData): Promise<ApiResponse<AdminProgram>> {
    await delay(600);

    try {
      // Check for duplicate program name
      const existingProgram = mockPrograms.find(
        p => p.programName.toLowerCase() === programData.programName.toLowerCase() &&
          p.programType === programData.programType
      );

      if (existingProgram) {
        return {
          success: false,
          error: 'A program with this name and type already exists'
        };
      }

      const newProgram: AdminProgram = {
        id: generateId(),
        programName: programData.programName,
        programType: programData.programType,
        degreeType: programData.degreeType,
        description: programData.description,
        totalCreditsRequired: programData.totalCreditsRequired,
        requirements: programData.requirements.map((section: any) => ({
          ...section,
          id: section.id || generateId()
        })),
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      mockPrograms.push(newProgram);

      return {
        success: true,
        data: newProgram,
        message: 'Program created successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to create program'
      };
    }
  },

  // Update an existing program
  async updateProgram(id: string, programData: ProgramFormData): Promise<ApiResponse<AdminProgram>> {
    await delay(600);

    try {
      const programIndex = mockPrograms.findIndex(p => p.id === id);

      if (programIndex === -1) {
        return {
          success: false,
          error: 'Program not found'
        };
      }

      // Check for duplicate program name (excluding current program)
      const existingProgram = mockPrograms.find(
        p => p.id !== id &&
          p.programName.toLowerCase() === programData.programName.toLowerCase() &&
          p.programType === programData.programType
      );

      if (existingProgram) {
        return {
          success: false,
          error: 'A program with this name and type already exists'
        };
      }

      const updatedProgram: AdminProgram = {
        ...mockPrograms[programIndex],
        programName: programData.programName,
        programType: programData.programType,
        degreeType: programData.degreeType,
        description: programData.description,
        totalCreditsRequired: programData.totalCreditsRequired,
        requirements: programData.requirements.map((section: any) => ({
          ...section,
          id: section.id || generateId()
        })),
        updatedAt: new Date().toISOString()
      };

      mockPrograms[programIndex] = updatedProgram;

      return {
        success: true,
        data: updatedProgram,
        message: 'Program updated successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to update program'
      };
    }
  },

  // Delete a program
  async deleteProgram(id: string): Promise<ApiResponse<null>> {
    await delay(300);

    try {
      const programIndex = mockPrograms.findIndex(p => p.id === id);

      if (programIndex === -1) {
        return {
          success: false,
          error: 'Program not found'
        };
      }

      mockPrograms.splice(programIndex, 1);

      return {
        success: true,
        data: null,
        message: 'Program deleted successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to delete program'
      };
    }
  },

  // Duplicate a program
  async duplicateProgram(id: string): Promise<ApiResponse<AdminProgram>> {
    await delay(400);

    try {
      const originalProgram = mockPrograms.find(p => p.id === id);

      if (!originalProgram) {
        return {
          success: false,
          error: 'Program not found'
        };
      }

      const duplicatedProgram: AdminProgram = {
        ...originalProgram,
        id: generateId(),
        programName: `${originalProgram.programName} (Copy)`,
        requirements: originalProgram.requirements.map((section: any) => ({
          ...section,
          id: generateId(),
          requirements: section.requirements.map((rule: any) => ({
            ...rule,
            id: generateId()
          }))
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      mockPrograms.push(duplicatedProgram);

      return {
        success: true,
        data: duplicatedProgram,
        message: 'Program duplicated successfully'
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to duplicate program'
      };
    }
  },

  // Bulk operations
  async bulkUpdatePrograms(
    programIds: string[],
    updates: Partial<AdminProgram>
  ): Promise<ApiResponse<AdminProgram[]>> {
    await delay(800);

    try {
      const updatedPrograms: AdminProgram[] = [];

      for (const id of programIds) {
        const programIndex = mockPrograms.findIndex(p => p.id === id);
        if (programIndex !== -1) {
          mockPrograms[programIndex] = {
            ...mockPrograms[programIndex],
            ...updates,
            updatedAt: new Date().toISOString()
          };
          updatedPrograms.push(mockPrograms[programIndex]);
        }
      }

      return {
        success: true,
        data: updatedPrograms,
        message: `${updatedPrograms.length} program(s) updated successfully`
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to update programs'
      };
    }
  },

  async bulkDeletePrograms(programIds: string[]): Promise<ApiResponse<null>> {
    await delay(600);

    try {
      const initialCount = mockPrograms.length;
      mockPrograms = mockPrograms.filter(p => !programIds.includes(p.id!));
      const deletedCount = initialCount - mockPrograms.length;

      return {
        success: true,
        data: null,
        message: `${deletedCount} program(s) deleted successfully`
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to delete programs'
      };
    }
  },

  // Search programs
  async searchPrograms(query: string, limit = 10): Promise<ApiResponse<AdminProgram[]>> {
    await delay(200);

    try {
      const normalizedQuery = query.toLowerCase();

      const results = mockPrograms
        .filter(program =>
          program.programName.toLowerCase().includes(normalizedQuery) ||
          program.description.toLowerCase().includes(normalizedQuery)
        )
        .slice(0, limit);

      return {
        success: true,
        data: results
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to search programs'
      };
    }
  },

  // Get program statistics
  async getProgramStats(): Promise<ApiResponse<{
    total: number;
    active: number;
    inactive: number;
    majors: number;
    minors: number;
    averageCredits: number;
    creditRanges: Record<string, number>;
  }>> {
    await delay(150);

    try {
      const total = mockPrograms.length;
      const active = mockPrograms.filter(p => p.isActive).length;
      const inactive = total - active;
      const majors = mockPrograms.filter(p => p.programType === 'Major').length;
      const minors = mockPrograms.filter(p => p.programType === 'Minor').length;
      const averageCredits = mockPrograms.reduce((sum, p) => sum + p.totalCreditsRequired, 0) / total;

      // Credit ranges
      const creditRanges: Record<string, number> = {
        '0-20': 0,
        '21-40': 0,
        '41-60': 0,
        '61-80': 0,
        '81-120': 0,
        '120+': 0
      };

      mockPrograms.forEach(program => {
        const credits = program.totalCreditsRequired;
        if (credits <= 20) creditRanges['0-20']++;
        else if (credits <= 40) creditRanges['21-40']++;
        else if (credits <= 60) creditRanges['41-60']++;
        else if (credits <= 80) creditRanges['61-80']++;
        else if (credits <= 120) creditRanges['81-120']++;
        else creditRanges['120+']++;
      });

      return {
        success: true,
        data: {
          total,
          active,
          inactive,
          majors,
          minors,
          averageCredits: Math.round(averageCredits * 100) / 100,
          creditRanges
        }
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to get program statistics'
      };
    }
  },

  // Validate program requirements
  async validateProgram(programData: ProgramFormData): Promise<ApiResponse<{
    isValid: boolean;
    warnings: string[];
    creditCalculation: {
      estimatedTotal: number;
      sectionBreakdown: Record<string, number>;
    };
  }>> {
    await delay(300);

    try {
      const warnings: string[] = [];
      let estimatedTotal = 0;
      const sectionBreakdown: Record<string, number> = {};

      // Validate each section
      programData.requirements.forEach((section: any) => {
        let sectionCredits = 0;

        section.requirements.forEach((rule: any) => {
          // For new-style program requirements, we can't easily estimate credits
          // without a full tree traversal, so we'll just use a simple estimate
          sectionCredits += 3; // Assume 3 credits per requirement
        });

        sectionBreakdown[section.title] = Math.round(sectionCredits);
        estimatedTotal += sectionCredits;
      });

      estimatedTotal = Math.round(estimatedTotal);

      // Generate warnings
      if (estimatedTotal > programData.totalCreditsRequired + 10) {
        warnings.push('Estimated credits significantly exceed the required total');
      } else if (estimatedTotal < programData.totalCreditsRequired - 10) {
        warnings.push('Estimated credits are significantly below the required total');
      }

      if (programData.requirements.length === 0) {
        warnings.push('Program has no requirement sections defined');
      }

      const hasEmptySections = programData.requirements.some((section: any) => section.requirements.length === 0);
      if (hasEmptySections) {
        warnings.push('Some sections have no requirements defined');
      }

      return {
        success: true,
        data: {
          isValid: warnings.length === 0,
          warnings,
          creditCalculation: {
            estimatedTotal,
            sectionBreakdown
          }
        }
      };
    } catch (error) {
      return {
        success: false,
        error: 'Failed to validate program'
      };
    }
  }
};