// app/courses/page.tsx
'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { courseApi } from '@/lib/api';
import { CourseCard } from '@/app/components/CourseCard';
import { CourseSearch } from '@/app/components/CourseSearch';
import { CourseFilters, type CourseFilterOptions } from '@/app/components/CourseFilters';
import { applyCourseFilters } from '@/lib/courseFiltering';
import { Loader2 } from 'lucide-react';

export default function CoursesPage() {
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [filters, setFilters] = useState<CourseFilterOptions>({});

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: courseApi.getDepartments,
  });

  const { data: deptCourses, isLoading: coursesLoading } = useQuery({
    queryKey: ['courses', 'department', selectedDept],
    queryFn: () => courseApi.getDepartmentCourses(selectedDept),
    enabled: !!selectedDept,
  });

  // Apply filters to the courses
  const filteredCourses = useMemo(() => {
    if (!deptCourses || !selectedDept) return [];
    return applyCourseFilters(deptCourses, filters);
  }, [deptCourses, filters, selectedDept]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold text-gray-900 mb-8">Courses</h1>

      <div className="grid lg:grid-cols-4 gap-8">
        <div className="lg:col-span-1">
          <h2 className="font-semibold text-gray-900 mb-4">Departments</h2>
          <div className="space-y-1">
            <button
              onClick={() => setSelectedDept('')}
              className={`w-full text-left px-3 py-2 rounded hover:bg-gray-100 ${!selectedDept ? 'bg-blue-50 text-blue-700' : 'text-gray-700'
                }`}
            >
              All Departments
            </button>
            {departments?.map((dept) => (
              <button
                key={dept.code}
                onClick={() => setSelectedDept(dept.code)}
                className={`w-full text-left px-3 py-2 rounded hover:bg-gray-100 ${selectedDept === dept.code
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-700'
                  }`}
              >
                {dept.code} ({dept.course_count})
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3">
          {!selectedDept ? (
            <div>
              <h2 className="text-xl font-semibold mb-4 text-gray-800">Search Courses</h2>
              <CourseSearch />
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-semibold mb-4 text-gray-800">
                {departments?.find(d => d.code === selectedDept)?.name || selectedDept} ({selectedDept}) Courses
                {filteredCourses.length !== deptCourses?.length && (
                  <span className="ml-2 text-sm text-gray-700">
                    ({filteredCourses.length} of {deptCourses?.length} courses)
                  </span>
                )}
              </h2>

              <CourseFilters
                filters={filters}
                onFiltersChange={setFilters}
                className="mb-6"
              />

              {coursesLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                </div>
              ) : filteredCourses.length > 0 ? (
                <div className="grid gap-4">
                  {filteredCourses.map((course) => (
                    <CourseCard key={course.course_id} course={course} />
                  ))}
                </div>
              ) : deptCourses && deptCourses.length > 0 ? (
                <div className="text-center py-8">
                  <p className="text-gray-700">
                    No courses match the current filters. Try adjusting your filters.
                  </p>
                </div>
              ) : (
                <div className="text-center py-8">
                  <p className="text-gray-700">
                    No courses found for {selectedDept}.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}