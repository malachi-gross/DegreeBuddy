// app/components/planner/ContinuousTimeline.tsx
'use client';

import { useState, useEffect, useRef } from 'react';
import { Semester } from '@/types/planner';
import { useSchedule } from '@/contexts/ScheduleContext';
import { Plus, Calendar, ChevronDown, GripVertical, LayoutGrid, List, Trash2, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CourseReorderModal } from './CourseReorderModal';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
} from '@dnd-kit/core';
import { useDraggable, useDroppable } from '@dnd-kit/core';

interface ContinuousTimelineProps {
  onAddCourse: (semesterId: string) => void;
  onCourseClick?: (courseId: string) => void;
}

type ViewMode = 'grid' | 'list';

// Draggable Course Component
interface DraggableCourseProps {
  courseId: string;
  courseName: string;
  credits: string;
  semesterId: string;
  onRemove: () => void;
  onCourseClick?: (courseId: string) => void;
}

// Draggable Course Component (List View)
function DraggableCourse({ courseId, courseName, credits, semesterId, onRemove, onCourseClick }: DraggableCourseProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${semesterId}-${courseId}`,
    data: { courseId, semesterId },
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'text-sm text-gray-800 flex items-center justify-between py-1 hover:bg-gray-50 px-2 rounded cursor-pointer',
        isDragging && 'opacity-50'
      )}
      onClick={() => onCourseClick?.(courseId)}
    >
      <div className="flex items-center gap-2 flex-1">
        <button
          {...listeners}
          {...attributes}
          className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="w-4 h-4" />
        </button>
        <span>
          <span className="font-medium">{courseId}</span> - {courseName}
          {credits && <span className="text-gray-500 ml-2">({credits} cr)</span>}
        </span>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className="text-gray-400 hover:text-red-600 text-xs"
      >
        ✕
      </button>
    </div>
  );
}

// Compact Draggable Course Component (Grid View)
interface CompactDraggableCourseProps {
  courseId: string;
  courseName: string;
  credits: string;
  semesterId: string;
  onRemove: () => void;
  onCourseClick?: (courseId: string) => void;
}

function CompactDraggableCourse({ courseId, courseName, credits, semesterId, onRemove, onCourseClick }: CompactDraggableCourseProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${semesterId}-${courseId}`,
    data: { courseId, semesterId },
  });

  return (
    <div
      ref={setNodeRef}
      onClick={() => onCourseClick?.(courseId)}
      className={cn(
        'bg-gray-50 p-2 rounded border border-gray-200 group hover:border-gray-300 transition-colors cursor-pointer hover:bg-gray-100',
        isDragging && 'opacity-50'
      )}
    >
      <div className="flex items-start gap-2">
        <button
          {...listeners}
          {...attributes}
          className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600 mt-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="w-3 h-3" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-1">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="font-medium text-xs text-gray-900 truncate">{courseId}</span>
              {credits && (
                <span className="text-xs text-gray-500 flex-shrink-0">({credits} cr)</span>
              )}
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-600 transition-all flex-shrink-0"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className="text-xs text-gray-600 truncate mt-0.5">{courseName}</p>
        </div>
      </div>
    </div>
  );
}

// Droppable Semester Section Component (for List View)
interface DroppableSemesterProps {
  semester: Semester;
  onAddCourse: (semesterId: string) => void;
  onRemoveCourse: (semesterId: string, courseId: string) => void;
  onReorder: (semesterId: string) => void;
  onCourseClick?: (courseId: string) => void;
}

function DroppableSemester({ semester, onAddCourse, onRemoveCourse, onReorder, onCourseClick }: DroppableSemesterProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: semester.id,
    data: { semesterId: semester.id },
  });

  const isSummer = semester.term === 'Summer I' || semester.term === 'Summer II';

  // Calculate total credits for the semester
  const totalCredits = semester.courses.reduce((sum, course) => {
    return sum + (parseInt(course.credits) || 0);
  }, 0);

  const creditWarning = totalCredits > 18 || (totalCredits > 0 && totalCredits < 12 && !isSummer);

  return (
    <div ref={setNodeRef}>
      {/* Semester Header */}
      <div className="flex items-center gap-2 mb-2">
        <Calendar className={cn('w-4 h-4', isSummer ? 'text-orange-600' : 'text-gray-700')} />
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className={cn(
              'font-semibold text-sm',
              isSummer ? 'text-orange-800' : 'text-gray-900'
            )}>
              {semester.term} {semester.year}
            </h3>
            <span className={cn(
              'text-xs',
              creditWarning ? 'text-amber-600 font-medium' : isSummer ? 'text-orange-600' : 'text-gray-600'
            )}>
              {semester.courses.length} course{semester.courses.length !== 1 ? 's' : ''} • {totalCredits} credits
              {creditWarning && (
                <span className="ml-1">
                  {totalCredits > 18 ? '(overload)' : totalCredits > 0 ? '(underload)' : ''}
                </span>
              )}
            </span>
          </div>
        </div>
        <button
          onClick={() => onAddCourse(semester.id)}
          className="text-blue-600 hover:text-blue-700 text-xs flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          Add Course
        </button>
        {semester.courses.length > 1 && (
          <button
            onClick={() => onReorder(semester.id)}
            className="ml-1 text-gray-600 hover:text-gray-800 text-xs flex items-center gap-1"
            title="Reorder courses"
          >
            <ArrowUpDown className="w-3 h-3" />
            Reorder
          </button>
        )}
      </div>

      {/* Course List - Drop Zone */}
      <div className={cn(
        'space-y-1 pl-6 min-h-[40px] rounded transition-colors',
        isOver && 'bg-blue-50 border-2 border-dashed border-blue-400'
      )}>
        {semester.courses.length === 0 ? (
          <div className="text-gray-400 text-sm italic py-2">
            {isOver ? 'Drop course here' : 'No courses'}
          </div>
        ) : (
          semester.courses.map((course) => (
            <DraggableCourse
              key={course.course_id}
              courseId={course.course_id}
              courseName={course.name}
              credits={course.credits}
              semesterId={semester.id}
              onRemove={() => onRemoveCourse(semester.id, course.course_id)}
              onCourseClick={onCourseClick}
            />
          ))
        )}
      </div>
    </div>
  );
}

// Droppable Semester Card Component (for Grid View)
interface DroppableSemesterCardProps {
  semester: Semester;
  onAddCourse: (semesterId: string) => void;
  onRemoveCourse: (semesterId: string, courseId: string) => void;
  onReorder: (semesterId: string) => void;
  onCourseClick?: (courseId: string) => void;
}

function DroppableSemesterCard({ semester, onAddCourse, onRemoveCourse, onReorder, onCourseClick }: DroppableSemesterCardProps) {
  const { removeSemester, getTotalCredits, schedule } = useSchedule();
  const totalCredits = getTotalCredits(semester.id);

  const { setNodeRef, isOver } = useDroppable({
    id: semester.id,
    data: { semesterId: semester.id },
  });

  // Determine if this semester is part of the core 4-year plan or an extension
  const isExtensionSemester = () => {
    const fallSemesters = schedule.semesters
      .filter(s => s.term === 'Fall')
      .sort((a, b) => a.year - b.year);

    if (fallSemesters.length === 0) return false;

    const startingYear = fallSemesters[0].year;
    const coreEndYear = startingYear + 3;

    if (semester.term === 'Fall') {
      return semester.year > coreEndYear;
    } else if (semester.term === 'Spring') {
      return semester.year > coreEndYear + 1;
    }

    return true;
  };

  const isSummer = semester.term === 'Summer I' || semester.term === 'Summer II';
  const creditWarning = totalCredits > 18 || (totalCredits > 0 && totalCredits < 12 && !isSummer);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex-shrink-0 bg-white rounded-lg shadow-sm border transition-all duration-200 w-full',
        isOver && 'border-blue-500 bg-blue-50'
      )}
    >
      {/* Header */}
      <div
        className={cn(
          'p-3 border-b bg-gray-50 rounded-t-lg',
          isSummer && 'bg-orange-50 border-orange-200'
        )}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Calendar className={cn('w-4 h-4', isSummer ? 'text-orange-600' : 'text-gray-700')} />
            <div>
              <h3 className={cn(
                'font-medium text-sm',
                isSummer ? 'text-orange-800' : 'text-gray-900'
              )}>
                {semester.term} {semester.year}
              </h3>
              <div className={cn(
                'text-xs',
                creditWarning ? 'text-amber-600' : isSummer ? 'text-orange-600' : 'text-gray-700'
              )}>
                {semester.courses.length} course{semester.courses.length !== 1 ? 's' : ''} • {totalCredits} credits
                {creditWarning && (
                  <span className="ml-1">
                    {totalCredits > 18 ? '(overload)' : totalCredits > 0 ? '(underload)' : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center space-x-1">
            {semester.courses.length > 1 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onReorder(semester.id);
                }}
                className="p-1 text-gray-400 hover:text-gray-600 transition-colors"
                title="Reorder courses"
              >
                <ArrowUpDown className="w-3 h-3" />
              </button>
            )}
            {isExtensionSemester() && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  removeSemester(semester.id);
                }}
                className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                title={
                  semester.term === 'Summer I' || semester.term === 'Summer II'
                    ? "Remove summer session"
                    : "Remove extension semester"
                }
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Course List */}
      <div className="overflow-hidden">
        <div className="p-3 flex flex-col h-full">
          <div className="flex-1 overflow-y-auto max-h-48">
            <div className="space-y-1.5">
              {semester.courses.map((course) => (
                <CompactDraggableCourse
                  key={course.course_id}
                  courseId={course.course_id}
                  courseName={course.name}
                  credits={course.credits}
                  semesterId={semester.id}
                  onRemove={() => onRemoveCourse(semester.id, course.course_id)}
                  onCourseClick={onCourseClick}
                />
              ))}
              {semester.courses.length === 0 && (
                <div className="text-center py-6 text-gray-400 text-xs">
                  {isOver ? 'Drop course here' : 'Drop courses here'}
                </div>
              )}
            </div>
          </div>

          {/* Add Course Button */}
          <button
            onClick={() => onAddCourse(semester.id)}
            className="w-full mt-3 py-1.5 border-2 border-dashed border-gray-300 rounded-lg text-gray-700 hover:border-blue-500 hover:text-blue-600 transition-colors flex items-center justify-center gap-2 text-xs flex-shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Course
          </button>
        </div>
      </div>
    </div>
  );
}

export function ContinuousTimeline({ onAddCourse, onCourseClick }: ContinuousTimelineProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [showSummerDropdown, setShowSummerDropdown] = useState(false);
  const [activeDragCourse, setActiveDragCourse] = useState<{ id: string; name: string } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [reorderSemesterId, setReorderSemesterId] = useState<string | null>(null);
  const summerDropdownRef = useRef<HTMLDivElement>(null);
  const {
    schedule,
    addSummerSemester,
    addNextSemester,
    getLastSemester,
    moveCourse,
    removeCourse,
    reorderCourses,
    validateCourseAddition
  } = useSchedule();

  // Setup drag sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement required to start drag
      },
    })
  );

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

  // Drag handlers
  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const data = active.data.current as { courseId: string; semesterId: string };

    // Find the course name for the overlay
    const semester = sortedSemesters.find(s => s.id === data.semesterId);
    const course = semester?.courses.find(c => c.course_id === data.courseId);

    if (course) {
      setActiveDragCourse({ id: course.course_id, name: course.name });
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    setActiveDragCourse(null);

    if (!over) return;

    const activeData = active.data.current as { courseId: string; semesterId: string };
    const overData = over.data.current as { semesterId: string };

    // If dropped on the same semester, do nothing
    if (activeData.semesterId === overData.semesterId) {
      return;
    }

    // Validate if the course can be added to the target semester
    try {
      const validation = await validateCourseAddition(overData.semesterId, activeData.courseId);

      if (validation.isValid || validation.errors.length === 0) {
        // Prerequisites are met, perform the move
        moveCourse(activeData.semesterId, overData.semesterId, activeData.courseId);
        setValidationError(null);
      } else {
        // Prerequisites not met, show error
        const errorMsg = validation.errors[0] || 'Cannot move course to this semester';
        setValidationError(errorMsg);

        // Clear error after 5 seconds
        setTimeout(() => setValidationError(null), 5000);
      }
    } catch (error) {
      console.error('Error validating course move:', error);
      setValidationError('Unable to validate course prerequisites');
      setTimeout(() => setValidationError(null), 5000);
    }
  };

  // Reorder modal handlers
  const handleOpenReorder = (semesterId: string) => {
    setReorderSemesterId(semesterId);
  };

  const handleCloseReorder = () => {
    setReorderSemesterId(null);
  };

  const handleSaveReorder = (newCourseOrder: any[]) => {
    if (reorderSemesterId) {
      reorderCourses(reorderSemesterId, newCourseOrder);
      setReorderSemesterId(null);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="relative">
        {/* View Toggle */}
        <div className="flex items-center justify-end mb-4 gap-2">
          <div className="inline-flex rounded-lg border border-gray-300 bg-white p-1">
            <button
              onClick={() => setViewMode('list')}
              className={cn(
                'flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium transition-colors',
                viewMode === 'list'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              )}
            >
              <List className="w-4 h-4" />
              List
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={cn(
                'flex items-center gap-2 px-3 py-1.5 rounded text-sm font-medium transition-colors',
                viewMode === 'grid'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              )}
            >
              <LayoutGrid className="w-4 h-4" />
              Grid
            </button>
          </div>
        </div>

        {/* Validation Error Banner */}
        {validationError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-300 rounded-lg flex items-start gap-2">
            <svg className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1">
              <p className="text-sm font-medium text-red-800">Cannot move course</p>
              <p className="text-sm text-red-700 mt-1">{validationError}</p>
            </div>
            <button
              onClick={() => setValidationError(null)}
              className="text-red-600 hover:text-red-800"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        {/* List View */}
        {viewMode === 'list' && (
          <div className="space-y-6">
            {sortedSemesters.map((semester) => (
              <DroppableSemester
                key={semester.id}
                semester={semester}
                onAddCourse={onAddCourse}
                onRemoveCourse={removeCourse}
                onReorder={handleOpenReorder}
                onCourseClick={onCourseClick}
              />
            ))}

            {/* Add Semester Buttons */}
            <div className="flex gap-3 pt-4">
              <button
                onClick={addNextSemester}
                className="px-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors flex items-center gap-2 text-sm"
              >
                <Calendar className="w-4 h-4" />
                Add Next Semester
              </button>

              {availableSummerSessions.length > 0 && (
                <div ref={summerDropdownRef} className="relative">
                  <button
                    onClick={() => setShowSummerDropdown(!showSummerDropdown)}
                    className="px-4 py-2 bg-orange-50 border border-orange-300 rounded-lg text-orange-700 hover:bg-orange-100 transition-colors flex items-center gap-2 text-sm"
                  >
                    <Plus className="w-4 h-4" />
                    Add Summer Session
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  {showSummerDropdown && (
                    <div className="absolute bottom-full left-0 mb-2 z-50">
                      <div className="bg-white border-2 border-orange-400 rounded-lg shadow-2xl w-64 max-h-48 overflow-y-auto relative">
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
                      <div className="absolute left-4 -bottom-2 w-0 h-0 border-l-8 border-r-8 border-t-8 border-l-transparent border-r-transparent border-t-orange-400"></div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Grid View */}
        {viewMode === 'grid' && (
          <div>
            {/* Semester Cards - Clean 4-Column Grid */}
            <div className="grid grid-cols-4 gap-4 auto-rows-min">
              {sortedSemesters.map((semester) => (
                <div key={semester.id} className="relative">
                  <DroppableSemesterCard
                    semester={semester}
                    onAddCourse={onAddCourse}
                    onRemoveCourse={removeCourse}
                    onReorder={handleOpenReorder}
                    onCourseClick={onCourseClick}
                  />
                </div>
              ))}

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
                        {getLastSemester()?.term === 'Fall' ? 'Spring' : 'Fall'}{' '}
                        {getLastSemester()?.term === 'Fall'
                          ? getLastSemester()!.year + 1
                          : getLastSemester()!.year}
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
        )}
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeDragCourse ? (
          <div className="bg-white shadow-lg rounded px-3 py-2 border-2 border-blue-500">
            <span className="font-medium text-sm">{activeDragCourse.id}</span>
            <span className="text-sm text-gray-600"> - {activeDragCourse.name}</span>
          </div>
        ) : null}
      </DragOverlay>

      {/* Course Reorder Modal */}
      {reorderSemesterId && (() => {
        const semester = sortedSemesters.find(s => s.id === reorderSemesterId);
        if (!semester) return null;

        return (
          <CourseReorderModal
            semesterName={`${semester.term} ${semester.year}`}
            courses={semester.courses}
            onReorder={handleSaveReorder}
            onClose={handleCloseReorder}
          />
        );
      })()}
    </DndContext>
  );
}