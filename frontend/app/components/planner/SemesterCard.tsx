// app/components/planner/SemesterCard.tsx
'use client';

import { Semester } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { Calendar, Trash2, AlertCircle } from 'lucide-react';
import { CourseCard } from './CourseCard';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { cn } from '@/lib/utils';

interface SemesterCardProps {
  semester: Semester;
}

export function SemesterCard({ semester }: SemesterCardProps) {
  const { removeSemester, getTotalCredits, schedule } = useSchedule();
  const totalCredits = getTotalCredits(semester.id);

  // Determine if this semester is part of the core 4-year plan or an extension
  const isExtensionSemester = () => {
    // Get the starting year from the first Fall semester
    const fallSemesters = schedule.semesters
      .filter(s => s.term === 'Fall')
      .sort((a, b) => a.year - b.year);

    if (fallSemesters.length === 0) return false;

    const startingYear = fallSemesters[0].year;
    const coreEndYear = startingYear + 3; // 4 academic years: startingYear, +1, +2, +3

    // Core plan includes:
    // Fall startingYear through Spring (startingYear + 4)
    if (semester.term === 'Fall') {
      return semester.year > coreEndYear;
    } else if (semester.term === 'Spring') {
      return semester.year > coreEndYear + 1;
    }

    // Summer sessions are always removable
    return true;
  };

  const { setNodeRef, isOver } = useDroppable({
    id: semester.id,
    data: { type: 'semester', semester },
  });

  const creditWarning = totalCredits > 18 || (totalCredits > 0 && totalCredits < 12);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'bg-white rounded-lg shadow-sm border p-4 min-h-[300px] transition-colors',
        isOver && 'border-blue-500 bg-blue-50'
      )}
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center">
          <Calendar className="w-5 h-5 text-gray-700 mr-2" />
          <h3 className="font-semibold text-gray-900">
            {semester.term} {semester.year}
          </h3>
        </div>
        {/* Show remove button for summer sessions or extension semesters */}
        {isExtensionSemester() && (
          <button
            onClick={() => removeSemester(semester.id)}
            className="p-1 text-gray-400 hover:text-red-600 transition-colors"
            title={
              semester.term === 'Summer I' || semester.term === 'Summer II'
                ? "Remove summer session"
                : "Remove extension semester"
            }
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="mb-3">
        <div className={cn(
          'text-sm',
          creditWarning ? 'text-amber-600' : 'text-gray-700'
        )}>
          {totalCredits} credits
          {creditWarning && (
            <span className="ml-1">
              {totalCredits > 18 ? '(overload)' : totalCredits > 0 ? '(underload)' : ''}
            </span>
          )}
        </div>
      </div>

      <SortableContext
        items={semester.courses.map(c => c.course_id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-2 min-h-[200px]">
          {semester.courses.map((course) => (
            <CourseCard
              key={course.course_id}
              course={course}
              semesterId={semester.id}
            />
          ))}
          {semester.courses.length === 0 && (
            <div className="text-center py-8 text-gray-400">
              Drag courses here
            </div>
          )}
        </div>
      </SortableContext>
    </div>
  );
}