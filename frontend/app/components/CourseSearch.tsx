// app/components/CourseSearch.tsx
'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Loader2 } from 'lucide-react';
import { courseApi } from '@/lib/api';
import { CourseCard } from './CourseCard';
import { CourseFilters, type CourseFilterOptions } from './CourseFilters';
import { applyCourseFilters } from '@/lib/courseFiltering';
import { useDebounce } from '@/lib/hooks';

export function CourseSearch() {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<CourseFilterOptions>({});
  const debouncedQuery = useDebounce(searchQuery, 300);

  // Check if any filters are applied
  const hasFilters = Object.values(filters).some(value => {
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    if (typeof value === 'boolean') {
      return value === true; // Only true boolean values count as active filters
    }
    return value !== undefined && value !== '';
  });

  // Check if any filters are applied that don't require gen ed data
  const hasNonGenEdFilters = Object.entries(filters).some(([key, value]) => {
    if (key === 'genEd') return false; // Skip gen ed filters
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    if (typeof value === 'boolean') {
      return value === true; // Only true boolean values count as active filters
    }
    return value !== undefined && value !== '';
  });

  // Check if gen ed filters are applied (with or without other filters)
  const hasGenEdFilters = filters.genEd && filters.genEd.length > 0;

  // Get all departments for filter-based loading (only for non-gen-ed filters)
  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: courseApi.getDepartments,
    enabled: hasNonGenEdFilters && !debouncedQuery.trim(),
  });

  // Load courses based on filters when filters are applied (no search query)
  const { data: filteredSearchCourses, isLoading: filteredLoading } = useQuery({
    queryKey: ['courses', 'filtered', filters],
    queryFn: async () => {
      if (!departments || departments.length === 0) return [];

      // If department filter is specified, load only from that department
      if (filters.department) {
        // Pass all applicable filters to the API
        const apiFilters = {
          level: filters.level,
          credits: filters.credits,
          gradingStatus: filters.gradingStatus,
          genEd: filters.genEd,
          limit: 100
        };
        const courses = await courseApi.getDepartmentCourses(filters.department, apiFilters);

        // Apply client-side filtering for 'noRequisites' which isn't supported by the API
        return applyCourseFilters(courses, { noRequisites: filters.noRequisites });
      }

      // Otherwise load from multiple departments and take first 50 matching courses
      const coursePromises = departments.slice(0, 10).map(dept =>
        courseApi.getDepartmentCourses(dept.code, {
          level: filters.level,
          credits: filters.credits,
          gradingStatus: filters.gradingStatus,
          genEd: filters.genEd,
          limit: 10
        }).catch(() => [])
      );

      const allDepartmentCourses = await Promise.all(coursePromises);
      const allCourses = allDepartmentCourses.flat();

      // Apply noRequisites filter client-side and return first 50
      const filtered = applyCourseFilters(allCourses, { noRequisites: filters.noRequisites });
      return filtered.slice(0, 50);
    },
    enabled: hasNonGenEdFilters && !debouncedQuery.trim() && !!departments?.length,
  });

  // Load courses based on gen ed filters (no search query)
  // This is used whenever we have gen ed filters and no search query
  const { data: genEdFilteredCourses, isLoading: genEdLoading } = useQuery({
    queryKey: ['courses', 'gen-ed-filtered', filters.genEd],
    queryFn: () => courseApi.getCoursesByGenEd(filters.genEd || []),
    enabled: hasGenEdFilters && !debouncedQuery.trim(),
  });

  // Regular search when there's a query
  const { data: searchCourses, isLoading: searchLoading } = useQuery({
    queryKey: ['courses', 'search', debouncedQuery, filters.genEd],
    queryFn: async () => {
      if (!filters.genEd || filters.genEd.length === 0) {
        // No gen ed filters, do regular search
        return courseApi.searchCourses(debouncedQuery, 50);
      } else if (filters.genEd.length === 1) {
        // Single gen ed filter, use API filter
        return courseApi.searchCourses(debouncedQuery, 50, filters.genEd[0]);
      } else {
        // Multiple gen ed filters, make multiple calls and combine results
        const promises = filters.genEd.map(genEd =>
          courseApi.searchCourses(debouncedQuery, 50, genEd)
        );
        const results = await Promise.all(promises);

        // Combine and deduplicate results by course_id
        const allCourses = results.flat();
        const uniqueCourses = allCourses.filter((course, index, arr) =>
          arr.findIndex(c => c.course_id === course.course_id) === index
        );

        return uniqueCourses.slice(0, 50); // Limit to 50 total results
      }
    },
    enabled: debouncedQuery.length > 2,
  });

  // Determine which courses to use and loading state
  const courses = useMemo(() => {
    if (debouncedQuery.length > 2) {
      return searchCourses || [];
    } else if (hasGenEdFilters) {
      // Use gen ed filtered courses whenever gen ed filters are present
      return genEdFilteredCourses || [];
    } else if (hasNonGenEdFilters) {
      return filteredSearchCourses || [];
    }
    return [];
  }, [debouncedQuery, searchCourses, genEdFilteredCourses, filteredSearchCourses, hasGenEdFilters, hasNonGenEdFilters]);

  const isLoading = debouncedQuery.length > 2 ? searchLoading : (hasGenEdFilters ? genEdLoading : filteredLoading);

  // Apply additional filters to search results (when searching)
  const filteredCourses = useMemo(() => {
    if (debouncedQuery.length > 2) {
      // Apply filters to search results
      return applyCourseFilters(courses, filters);
    } else if (hasGenEdFilters) {
      // Gen ed filtered results already have gen ed filtering applied
      // Apply all other non-gen-ed filters to these results
      const nonGenEdFilters = { ...filters };
      delete nonGenEdFilters.genEd; // Remove gen ed since it's already applied
      return applyCourseFilters(courses, nonGenEdFilters);
    }
    // For department-filtered results, most filters are already applied by the API
    // but noRequisites is still applied client-side in the query function
    return courses;
  }, [courses, filters, debouncedQuery, hasGenEdFilters]);

  return (
    <div>
      <div className="relative mb-6">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search courses or apply filters to browse..."
          className="w-full pr-4 py-2 pl-12 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        {isLoading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
        )}
      </div>

      <CourseFilters
        filters={filters}
        onFiltersChange={setFilters}
        className="mb-6"
      />

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="ml-3 text-gray-700">
            {debouncedQuery.length > 2 ? 'Searching courses...' : 'Loading filtered courses...'}
          </p>
        </div>
      ) : filteredCourses && filteredCourses.length > 0 ? (
        <div>
          {(filteredCourses.length !== courses?.length || debouncedQuery.trim() || hasFilters) && (
            <p className="text-sm text-gray-700 mb-4">
              Showing {filteredCourses.length} courses
              {debouncedQuery.trim() && ` matching "${debouncedQuery}"`}
            </p>
          )}
          <div className="grid gap-4">
            {filteredCourses.map((course) => (
              <CourseCard key={course.course_id} course={course} />
            ))}
          </div>
        </div>
      ) : courses && courses.length > 0 && filteredCourses.length === 0 ? (
        <p className="text-gray-700 text-center py-8">
          No courses match the current filters. Try adjusting your filters.
        </p>
      ) : debouncedQuery.trim() && debouncedQuery.length > 2 && courses && courses.length === 0 ? (
        <p className="text-gray-700 text-center py-8">
          No courses found for "{debouncedQuery}"
        </p>
      ) : hasFilters && !isLoading ? (
        <p className="text-gray-700 text-center py-8">
          No courses match the selected filters
        </p>
      ) : !hasFilters && !debouncedQuery.trim() ? (
        <div className="text-center py-8">
          <p className="text-gray-700 mb-4">
            Apply filters or search to find courses
          </p>
          <p className="text-sm text-gray-400">
            Use the filters above or type 3+ characters to search
          </p>
        </div>
      ) : null}
    </div>
  );
}