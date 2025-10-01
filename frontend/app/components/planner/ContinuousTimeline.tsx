// app/components/planner/ContinuousTimeline.tsx
'use client';

import { useState, useEffect, useRef } from 'react';
import { Semester } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { CompactSemesterCard } from './CompactSemesterCard';
import { Plus, Calendar, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ContinuousTimelineProps {
  onAddCourse: (semesterId: string) => void;
}

export function ContinuousTimeline({ onAddCourse }: ContinuousTimelineProps) {
  const [showSummerDropdown, setShowSummerDropdown] = useState(false);
  const summerDropdownRef = useRef<HTMLDivElement>(null);
  const { schedule, addSummerSemester, addNextSemester, getLastSemester } = useSchedule();

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (summerDropdownRef.current && !summerDropdownRef.current.contains(event.target as Node)) {
        setShowSummerDropdown(false);
      }
    }

    if (showSummerDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showSummerDropdown]);

  // Sort semesters by academic progression (Fall -> Spring -> Summer pattern)
  const sortedSemesters = schedule.semesters.sort((a, b) => {
    // Create a comparison value that represents the academic order
    const getAcademicOrder = (semester: Semester) => {
      // Fall semesters start academic years
      if (semester.term === 'Fall') {
        return semester.year * 10 + 1;
      }
      // Spring follows Fall of the previous calendar year
      else if (semester.term === 'Spring') {
        return (semester.year - 1) * 10 + 2;
      }
      // Summer I follows Spring of the same calendar year
      else if (semester.term === 'Summer I') {
        return (semester.year - 1) * 10 + 3;
      }
      // Summer II follows Summer I of the same calendar year
      else if (semester.term === 'Summer II') {
        return (semester.year - 1) * 10 + 4;
      }
      return semester.year * 10;
    };

    return getAcademicOrder(a) - getAcademicOrder(b);
  });

  // Group semesters by academic year for year indicators
  const getAcademicYear = (semester: Semester) => {
    if (semester.term === 'Spring' || semester.term === 'Summer I' || semester.term === 'Summer II') {
      return semester.year - 1;
    }
    return semester.year;
  };


  // Get all possible summer session options
  const getAllSummerOptions = () => {
    const summerOptions: { year: number; term: 'Summer I' | 'Summer II'; label: string }[] = [];

    // Get the range of years covered by semesters
    const years = sortedSemesters.map(s => s.year);
    const minYear = Math.min(...years, new Date().getFullYear());
    const maxYear = Math.max(...years, new Date().getFullYear() + 4);

    for (let year = minYear; year <= maxYear; year++) {
      const hasSummerI = sortedSemesters.some(s => s.term === 'Summer I' && s.year === year);
      const hasSummerII = sortedSemesters.some(s => s.term === 'Summer II' && s.year === year);

      if (!hasSummerI) {
        summerOptions.push({ year, term: 'Summer I', label: `Summer I ${year}` });
      }
      if (!hasSummerII) {
        summerOptions.push({ year, term: 'Summer II', label: `Summer II ${year}` });
      }
    }

    return summerOptions;
  };

  const availableSummerSessions = getAllSummerOptions();

  return (
    <div className="relative">
      {/* Continuous Timeline */}
      <div className="relative">

        {/* Semester Cards - Clean 4-Column Grid */}
        <div className="grid grid-cols-4 gap-4 auto-rows-min">
          {sortedSemesters.map((semester, index) => {
            const col = index % 4;
            const isLastInRow = col === 3;
            const hasNextSemester = index < sortedSemesters.length - 1;

            return (
              <div key={semester.id} className="relative">


                <CompactSemesterCard
                  semester={semester}
                  onAddCourse={onAddCourse}
                  isLast={false}
                />
              </div>
            );
          })}

          {/* Add Next Semester - Integrated into grid */}
          <div className="flex items-center justify-center min-h-[200px]">
            <button
              onClick={addNextSemester}
              className="w-full h-full px-4 py-6 bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg text-gray-700 hover:border-blue-500 hover:text-blue-600 hover:bg-blue-50 transition-colors flex flex-col items-center justify-center gap-2"
            >
              <Calendar className="w-6 h-6" />
              <div className="text-center">
                <div className="text-sm font-medium">Add Semester</div>
                {getLastSemester() && (
                  <div className="text-xs text-gray-700">
                    {getLastSemester()?.term === 'Fall' ? 'Spring' : 'Fall'} {
                      getLastSemester()?.term === 'Fall'
                        ? getLastSemester()!.year + 1
                        : getLastSemester()!.year
                    }
                  </div>
                )}
              </div>
            </button>
          </div>

          {/* Add Summer Session - Unified dropdown button */}
          {availableSummerSessions.length > 0 && (
            <div ref={summerDropdownRef} className="flex items-center justify-center min-h-[200px] relative">
              <button
                onClick={() => setShowSummerDropdown(!showSummerDropdown)}
                className="w-full h-full px-4 py-6 bg-orange-50 border-2 border-dashed border-orange-300 rounded-lg text-orange-700 hover:border-orange-500 hover:bg-orange-100 transition-colors flex flex-col items-center justify-center gap-2"
              >
                <Plus className="w-6 h-6" />
                <div className="text-center">
                  <div className="text-sm font-medium">Add Summer Session</div>
                  <div className="text-xs flex items-center gap-1">
                    Select session <ChevronDown className="w-3 h-3" />
                  </div>
                </div>
              </button>

              {/* Summer Session Dropdown */}
              {showSummerDropdown && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3">
                  <div className="bg-white border-2 border-orange-400 rounded-lg shadow-2xl z-40 w-64 max-h-48 overflow-y-auto relative">
                    {availableSummerSessions.map((session) => (
                      <button
                        key={`${session.year}-${session.term}`}
                        onClick={() => {
                          addSummerSemester(session.year, session.term);
                          setShowSummerDropdown(false);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-orange-50 transition-colors flex items-center gap-2 border-b last:border-b-0"
                      >
                        <Plus className="w-4 h-4 text-orange-600" />
                        <span className="text-sm font-medium text-gray-900">{session.label}</span>
                      </button>
                    ))}
                  </div>
                  {/* Arrow indicator */}
                  <div className="absolute left-1/2 -translate-x-1/2 -bottom-2 w-0 h-0 border-l-8 border-r-8 border-t-8 border-l-transparent border-r-transparent border-t-orange-400"></div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Timeline - Clean grid without year indicators */}
      <div className="lg:hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {sortedSemesters.map((semester) => (
            <CompactSemesterCard
              key={`mobile-${semester.id}`}
              semester={semester}
              onAddCourse={onAddCourse}
              isLast={false}
            />
          ))}
        </div>

        {/* Mobile Add Semester */}
        <div className="pt-6">
          <button
            onClick={addNextSemester}
            className="w-full px-4 py-3 bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg text-gray-700 hover:border-blue-500 hover:text-blue-600 hover:bg-blue-50 transition-colors flex items-center justify-center gap-2"
          >
            <Calendar className="w-4 h-4" />
            Add Next Semester
          </button>
        </div>
      </div>
    </div>
  );
}