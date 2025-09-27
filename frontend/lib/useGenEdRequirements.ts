// lib/useGenEdRequirements.ts
import { useState, useEffect, useMemo } from 'react';
import { genEdApi, courseApi } from '@/lib/api';
import { GenEdCategory, GenEdRequirement, GenEdProgress } from '@/types/gen-ed';

export function useGenEdRequirements(completedCourses: string[] = []) {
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
    const requirements: GenEdRequirement[] = categories.map(category => {
      // Find courses that fulfill this gen ed requirement
      const fulfillingCourses = stableCompletedCourses.filter(courseId => {
        const courseGenEd = courseGenEdMap[courseId] || [];
        return courseGenEd.includes(category.category_code);
      });

      const isCompleted = fulfillingCourses.length > 0;

      return {
        id: `gen-ed-${category.id}`,
        categoryId: category.id,
        categoryCode: category.category_code,
        categoryName: category.category_name,
        categoryGroup: category.category_group,
        isCompleted,
        fulfillingCourses,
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
  }, [categories, stableCompletedCourses, courseGenEdMap]);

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