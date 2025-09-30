// lib/useGenEdRequirements.ts
import { useState, useEffect, useMemo } from 'react';
import { genEdApi, courseApi } from '@/lib/api';
import { GenEdCategory, GenEdRequirement, GenEdProgress } from '@/types/gen-ed';

// Optimize Focus Capacity (FC) gen ed assignments to maximize fulfillments
function optimizeGenEdAssignments(
  categories: GenEdCategory[],
  courseGenEdMap: Record<string, string[]>,
  completedCourses: string[]
): Record<string, string> {
  // Map of requirement code -> assigned course
  const assignments: Record<string, string> = {};

  // Identify FC requirements
  const fcRequirements = categories.filter(cat => cat.category_code.startsWith('FC-'));
  const fcCodes = fcRequirements.map(req => req.category_code);

  // Build capability matrix: course -> FC requirements it can fulfill
  const courseCapabilities: Record<string, string[]> = {};
  completedCourses.forEach(courseId => {
    const genEdFulfillments = courseGenEdMap[courseId] || [];
    const fcFulfillments = genEdFulfillments.filter(code => code.startsWith('FC-'));
    if (fcFulfillments.length > 0) {
      courseCapabilities[courseId] = fcFulfillments;
    }
  });

  // First pass: Assign courses that can only fulfill one FC requirement
  Object.entries(courseCapabilities).forEach(([courseId, capabilities]) => {
    if (capabilities.length === 1) {
      const fcCode = capabilities[0];
      if (!assignments[fcCode]) { // Only assign if not already assigned
        assignments[fcCode] = courseId;
      }
    }
  });

  // Second pass: Assign remaining courses to maximize total fulfillments
  const unassignedFCs = fcCodes.filter(fc => !assignments[fc]);
  const unassignedCourses = Object.entries(courseCapabilities)
    .filter(([courseId, capabilities]) => {
      // Course is unassigned if it's not used in any current assignment
      return !Object.values(assignments).includes(courseId) && capabilities.length > 1;
    });

  // Greedy assignment: assign each unassigned course to the FC with fewest options
  unassignedCourses.forEach(([courseId, capabilities]) => {
    const availableFCs = capabilities.filter(fc => unassignedFCs.includes(fc));
    if (availableFCs.length > 0) {
      // Choose the FC requirement with the fewest other course options
      const bestFC = availableFCs.reduce((best, fc) => {
        const otherOptions = Object.entries(courseCapabilities)
          .filter(([otherId, otherCaps]) => otherId !== courseId && otherCaps.includes(fc))
          .length;

        const bestOptions = Object.entries(courseCapabilities)
          .filter(([otherId, otherCaps]) => otherId !== courseId && otherCaps.includes(best))
          .length;

        return otherOptions < bestOptions ? fc : best;
      });

      if (!assignments[bestFC]) {
        assignments[bestFC] = courseId;
        unassignedFCs.splice(unassignedFCs.indexOf(bestFC), 1);
      }
    }
  });

  // Handle non-FC requirements normally (first course that can fulfill)
  categories.filter(cat => !cat.category_code.startsWith('FC-')).forEach(category => {
    const fulfillingCourse = completedCourses.find(courseId => {
      const courseGenEd = courseGenEdMap[courseId] || [];
      return courseGenEd.includes(category.category_code);
    });

    if (fulfillingCourse) {
      assignments[category.category_code] = fulfillingCourse;
    }
  });

  return assignments;
}

export function useGenEdRequirements(completedCourses: string[] = [], startingYear?: number) {
  const [categories, setCategories] = useState<GenEdCategory[]>([]);
  const [courseGenEdMap, setCourseGenEdMap] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchGenEdCategories() {
      try {
        setLoading(true);
        const data = await genEdApi.getCategories(false); // Only active categories
        setCategories(data);
        setError(null);
      } catch (err) {
        console.error('Failed to fetch gen ed categories:', err);
        setError('Failed to load general education requirements');
      } finally {
        setLoading(false);
      }
    }

    fetchGenEdCategories();
  }, []);

  // Stabilize completedCourses array to prevent infinite re-renders
  const stableCompletedCourses = useMemo(() => completedCourses, [JSON.stringify(completedCourses)]);

  // Fetch gen ed fulfillments for completed courses
  useEffect(() => {
    async function fetchCourseGenEdFulfillments() {
      if (stableCompletedCourses.length === 0) {
        setCourseGenEdMap({});
        return;
      }

      try {
        const courseGenEdPromises = stableCompletedCourses.map(async (courseId) => {
          try {
            const course = await courseApi.getCourse(courseId);
            return { courseId, genEd: course.gen_ed_fulfillments || [] };
          } catch (error) {
            console.warn(`Failed to fetch gen ed for course ${courseId}:`, error);
            return { courseId, genEd: [] };
          }
        });

        const results = await Promise.all(courseGenEdPromises);
        const newMap = results.reduce((acc, { courseId, genEd }) => {
          acc[courseId] = genEd;
          return acc;
        }, {} as Record<string, string[]>);

        setCourseGenEdMap(newMap);
      } catch (err) {
        console.error('Failed to fetch course gen ed fulfillments:', err);
      }
    }

    fetchCourseGenEdFulfillments();
  }, [stableCompletedCourses]);

  const genEdProgress = useMemo((): GenEdProgress => {
    // Get optimized assignments
    const assignments = optimizeGenEdAssignments(categories, courseGenEdMap, stableCompletedCourses);

    // Process categories and combine FY-SEMINAR and FY-LAUNCH, and HI- requirements
    const processedCategories = categories.filter(category => {
      // Skip FY-LAUNCH since we'll combine it with FY-SEMINAR
      // Skip all HI- requirements except the first one (we'll combine them all)
      const hiRequirements = ['HI-INTERN', 'HI-SERVICE', 'HI-PERFORM', 'HI-LEARNTA', 'HI-GENERAL', 'HI-COIL'];
      const isHiRequirement = hiRequirements.includes(category.category_code);

      if (category.category_code === 'FY-LAUNCH') return false;
      if (isHiRequirement && category.category_code !== 'HI-INTERN') return false; // Keep only the first HI- as representative

      // Skip FAD (Foundations of American Democracy) for students starting before 2025
      if (category.category_code === 'FAD' && startingYear && startingYear < 2025) return false;

      return true;
    });

    const requirements: GenEdRequirement[] = processedCategories.map(category => {
      // Special handling for FY-SEMINAR to combine with FY-LAUNCH
      if (category.category_code === 'FY-SEMINAR') {
        // Find courses that fulfill either FY-SEMINAR or FY-LAUNCH
        const fySeminarCourses = stableCompletedCourses.filter(courseId => {
          const courseGenEd = courseGenEdMap[courseId] || [];
          return courseGenEd.includes('FY-SEMINAR');
        });

        const fyLaunchCourses = stableCompletedCourses.filter(courseId => {
          const courseGenEd = courseGenEdMap[courseId] || [];
          return courseGenEd.includes('FY-LAUNCH');
        });

        const combinedFulfillingCourses = [...fySeminarCourses, ...fyLaunchCourses];

        // Check if either requirement is fulfilled
        const fySeminarAssigned = assignments['FY-SEMINAR'];
        const fyLaunchAssigned = assignments['FY-LAUNCH'];
        const assignedCourse = fySeminarAssigned || fyLaunchAssigned;
        const isCompleted = !!assignedCourse;

        return {
          id: `gen-ed-${category.id}`,
          categoryId: category.id,
          categoryCode: 'FY-SEMINAR/FY-LAUNCH', // Combined code
          categoryName: 'First-Year Seminar/Launch', // Combined name
          categoryGroup: category.category_group,
          isCompleted,
          fulfillingCourses: combinedFulfillingCourses,
          assignedCourse,
          conflictingRequirements: [],
          isConflicted: false,
          availableCourses: []
        };
      }

      // Special handling for HI- requirements to combine with second RESEARCH option
      if (category.category_code === 'HI-INTERN') {
        const hiRequirements = ['HI-INTERN', 'HI-SERVICE', 'HI-PERFORM', 'HI-LEARNTA', 'HI-GENERAL', 'HI-COIL'];

        // Find courses that fulfill any HI- requirement
        const hiCourses = stableCompletedCourses.filter(courseId => {
          const courseGenEd = courseGenEdMap[courseId] || [];
          return hiRequirements.some(hiCode => courseGenEd.includes(hiCode));
        });

        // Find courses that fulfill RESEARCH requirement
        const researchCourses = stableCompletedCourses.filter(courseId => {
          const courseGenEd = courseGenEdMap[courseId] || [];
          return courseGenEd.includes('RESEARCH');
        });

        // Check if any HI- requirement is fulfilled
        const hiAssignedCourse = hiRequirements
          .map(hiCode => assignments[hiCode])
          .find(course => course);

        // Check if we have a second RESEARCH course (different from the one assigned to RESEARCH requirement)
        const researchAssignedCourse = assignments['RESEARCH'];
        const secondResearchCourse = researchCourses.find(course => course !== researchAssignedCourse);

        // The High-Impact Experience is fulfilled by either an HI- course or a second RESEARCH course
        const assignedCourse = hiAssignedCourse || secondResearchCourse;
        const isCompleted = !!assignedCourse;

        const combinedFulfillingCourses = [...hiCourses, ...researchCourses.filter(course => course !== researchAssignedCourse)];

        return {
          id: `gen-ed-${category.id}`,
          categoryId: category.id,
          categoryCode: 'HIGH-IMPACT', // Combined code for all HI- requirements
          categoryName: 'High-Impact Experience/Research and Discovery', // Combined name
          categoryGroup: category.category_group,
          isCompleted,
          fulfillingCourses: combinedFulfillingCourses,
          assignedCourse,
          conflictingRequirements: [],
          isConflicted: false,
          availableCourses: []
        };
      }

      // Regular processing for other categories
      const fulfillingCourses = stableCompletedCourses.filter(courseId => {
        const courseGenEd = courseGenEdMap[courseId] || [];
        return courseGenEd.includes(category.category_code);
      });

      // Get the specifically assigned course for this requirement
      const assignedCourse = assignments[category.category_code];
      const isCompleted = !!assignedCourse;

      // For FC requirements, find conflicting assignments
      let conflictingRequirements: string[] = [];
      let isConflicted = false;

      if (assignedCourse && category.category_code.startsWith('FC-')) {
        const courseGenEd = courseGenEdMap[assignedCourse] || [];
        conflictingRequirements = courseGenEd.filter(code =>
          code.startsWith('FC-') && code !== category.category_code
        );
        isConflicted = conflictingRequirements.length > 0;
      }

      return {
        id: `gen-ed-${category.id}`,
        categoryId: category.id,
        categoryCode: category.category_code,
        categoryName: category.category_name,
        categoryGroup: category.category_group,
        isCompleted,
        fulfillingCourses,
        assignedCourse,
        conflictingRequirements,
        isConflicted,
        availableCourses: [] // TODO: Fetch courses that fulfill this requirement
      };
    });

    // Group requirements by category group
    const groupedCategories = requirements.reduce((acc, req) => {
      if (!acc[req.categoryGroup]) {
        acc[req.categoryGroup] = [];
      }
      acc[req.categoryGroup].push(req);
      return acc;
    }, {} as Record<string, GenEdRequirement[]>);

    const completedRequirements = requirements.filter(req => req.isCompleted).length;

    return {
      totalRequirements: requirements.length,
      completedRequirements,
      categories: requirements,
      groupedCategories
    };
  }, [categories, stableCompletedCourses, courseGenEdMap, startingYear]);

  return {
    genEdProgress,
    loading,
    error,
    refetch: () => {
      // Re-fetch categories
      setCategories([]);
      setLoading(true);
      genEdApi.getCategories(false).then(setCategories).catch(setError).finally(() => setLoading(false));
    }
  };
}