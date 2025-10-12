// app/components/planner/AcademicYearTimeline.tsx
'use client';

import { useState } from 'react';
import { Semester } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { CompactSemesterCard } from './CompactSemesterCard';
import { ChevronDown, Plus, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AcademicYearTimelineProps {
  academicYear: number;
  semesters: Semester[];
  onAddCourse: (semesterId: string) => void;
}

export function AcademicYearTimeline({ academicYear, semesters, onAddCourse }: AcademicYearTimelineProps) {
  const [showSummerOptions, setShowSummerOptions] = useState(false);
  const { addSummerSemester } = useSchedule();

  const fallYear = academicYear;
  const springYear = academicYear + 1;

  // Sort semesters by term order
  const sortedSemesters = semesters.sort((a, b) => {
    const termOrder = { 'Fall': 1, 'Spring': 2, 'Summer I': 3, 'Summer II': 4 };
    return (termOrder[a.term] || 0) - (termOrder[b.term] || 0);
  });

  const hasSummerI = semesters.some(s => s.term === 'Summer I');
  const hasSummerII = semesters.some(s => s.term === 'Summer II');
  const canAddSummer = !hasSummerI || !hasSummerII;

  // Calculate total credits for the year
  const totalYearCredits = semesters.reduce((total, sem) => {
    return total + sem.courses.reduce((semTotal, course) =>
      semTotal + parseInt(course.credits || '0'), 0
    );
  }, 0);

  const totalCourses = semesters.reduce((total, sem) => total + sem.courses.length, 0);

  return (
    <div className="bg-white rounded-lg border shadow-sm overflow-hidden mb-6">
      {/* Year Header */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-b px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-gray-900">
              Academic Year {academicYear}-{academicYear + 1}
            </h3>
            <p className="text-sm text-gray-700">
              {totalCourses} courses • {totalYearCredits} credits
            </p>
          </div>

          {/* Summer Session Management */}
          {canAddSummer && (
            <div className="relative">
              <button
                onClick={() => setShowSummerOptions(!showSummerOptions)}
                className="px-3 py-2 text-sm bg-orange-100 text-orange-700 border border-orange-300 rounded-lg hover:bg-orange-200 transition-colors flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add Summer Session
                <ChevronDown className={cn(
                  "w-4 h-4 transition-transform",
                  showSummerOptions && "rotate-180"
                )} />
              </button>

              {showSummerOptions && (
                <div className="absolute right-0 top-full mt-1 bg-white border rounded-lg shadow-lg z-10 min-w-40">
                  {!hasSummerI && (
                    <button
                      onClick={() => {
                        addSummerSemester(springYear, 'Summer I');
                        setShowSummerOptions(false);
                      }}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                    >
                      <Calendar className="w-4 h-4" />
                      Summer I {springYear}
                    </button>
                  )}
                  {!hasSummerII && (
                    <button
                      onClick={() => {
                        addSummerSemester(springYear, 'Summer II');
                        setShowSummerOptions(false);
                      }}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-t"
                    >
                      <Calendar className="w-4 h-4" />
                      Summer II {springYear}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Semester Timeline */}
      <div className="p-3 md:p-6">
        <div className="relative">
          {/* Desktop: Horizontal layout with timeline */}
          <div className="hidden md:flex overflow-x-auto pb-4 gap-4">
            {sortedSemesters.map((semester, index) => (
              <div key={semester.id} className="relative">
                {/* Timeline connector */}
                {index < sortedSemesters.length - 1 && (
                  <div className="absolute top-8 right-[-16px] w-8 h-0.5 bg-gradient-to-r from-blue-400 to-blue-300 lg:block z-10" />
                )}

                {/* Timeline dot */}
                <div className="absolute top-6 left-1/2 transform -translate-x-1/2 w-3 h-3 bg-blue-500 rounded-full border-2 border-white shadow-sm lg:block z-20" />

                <CompactSemesterCard
                  semester={semester}
                  onAddCourse={onAddCourse}
                  isLast={index === sortedSemesters.length - 1}
                />
              </div>
            ))}

            {/* Empty state if no semesters */}
            {sortedSemesters.length === 0 && (
              <div className="flex-1 text-center py-8 text-gray-700">
                <p>No semesters planned for this academic year</p>
              </div>
            )}
          </div>

          {/* Mobile: Vertical layout */}
          <div className="md:hidden space-y-4">
            {sortedSemesters.map((semester) => (
              <CompactSemesterCard
                key={semester.id}
                semester={semester}
                onAddCourse={onAddCourse}
                isLast={false}
              />
            ))}

            {/* Empty state if no semesters */}
            {sortedSemesters.length === 0 && (
              <div className="text-center py-8 text-gray-700">
                <p>No semesters planned for this academic year</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}