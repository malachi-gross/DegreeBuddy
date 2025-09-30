// app/planner/page.tsx
'use client';

import { useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Plus, Save, Download, Calendar, CalendarDays } from 'lucide-react';
import { ScheduleProvider, useSchedule } from '@/contexts/ScheduleContext';
import { SemesterCard } from '@/app/components/planner/SemesterCard';
import { AcademicYearTimeline } from '@/app/components/planner/AcademicYearTimeline';
import { ContinuousTimeline } from '@/app/components/planner/ContinuousTimeline';
import { ProgressDashboard } from '@/app/components/planner/ProgressDashboard';
import { CollapsibleSidebar } from '@/app/components/planner/CollapsibleSidebar';
import { CourseCard } from '@/app/components/planner/CourseCard';
import { CourseSelector } from '@/app/components/planner/CourseSearch';
import { PlannedCourse } from '@/types/planner';
import { calculateRequirementProgress } from '@/lib/requirementTracking';
import { useGenEdRequirements } from '@/lib/useGenEdRequirements';
import { useClickOutside } from '@/lib/useClickOutside';

function PlannerContent() {
  const {
    schedule,
    selectedPrograms,
    addSemester,
    moveCourse,
    addCourseWithValidation,
    addProgram,
    removeProgram,
    getCompletedCourses,
    setStartingYear,
    addSummerSemester,
    getCurrentAcademicYear,
    addNextSemester,
    getLastSemester
  } = useSchedule();
  const [showCourseSelector, setShowCourseSelector] = useState(false);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string | null>(null);
  const [activeCourse, setActiveCourse] = useState<PlannedCourse | null>(null);
  const [genEdFilter, setGenEdFilter] = useState<string | undefined>(undefined);

  // Configure drag sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  // Handle clicking outside the course selector modal to close it
  const closeCourseSelector = () => {
    setShowCourseSelector(false);
    setGenEdFilter(undefined);
  };

  const courseSelectorRef = useClickOutside<HTMLDivElement>(closeCourseSelector, showCourseSelector);

  const completedCourses = getCompletedCourses();
  const requirementProgress = calculateRequirementProgress(selectedPrograms, completedCourses);
  const currentAcademicYear = schedule.semesters.length > 0 ? schedule.semesters[0].year : getCurrentAcademicYear();
  const { genEdProgress } = useGenEdRequirements(completedCourses, currentAcademicYear);

  const handleDragStart = (event: any) => {
    const { active } = event;
    if (active.data.current?.type === 'course') {
      setActiveCourse(active.data.current.course);
    } else if (active.data.current?.type === 'requirement-course') {
      setActiveCourse(active.data.current.course);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCourse(null);

    if (!over || !active.data.current) return;

    const activeData = active.data.current;
    const overData = over.data.current;

    if (!overData) return;

    // Handle course dragging between semesters
    if (activeData.type === 'course') {
      const fromSemesterId = activeData.semesterId;
      const course = activeData.course;

      // Check if dropping on a semester
      if (overData.type === 'semester' && overData.semester) {
        const toSemesterId = overData.semester.id;

        if (fromSemesterId !== toSemesterId) {
          moveCourse(fromSemesterId, toSemesterId, course.course_id);
        }
      }
    }

    // Handle requirement course dragging to semesters
    if (activeData.type === 'requirement-course') {
      const course = activeData.course;

      // Check if dropping on a semester
      if (overData.type === 'semester' && overData.semester) {
        const semesterId = overData.semester.id;
        // Use validation when adding from requirements
        addCourseWithValidation(semesterId, course).catch(console.error);
      }
    }
  };

  const handleAddCourse = () => {
    // This callback is triggered when course is successfully added via validation
    setShowCourseSelector(false);
    setSelectedSemesterId(null);
    setGenEdFilter(undefined);
  };

  const openCourseSelector = (semesterId: string) => {
    setGenEdFilter(undefined); // Clear any gen ed filter for regular course search
    setSelectedSemesterId(semesterId);
    setShowCourseSelector(true);
  };

  const handleAddCourseFromRequirement = async (courseId: string) => {
    // Check if this is a search request
    if (courseId.startsWith('search:')) {
      const genEdCode = courseId.replace('search:', '');
      // For gen ed searches, open the course selector with gen ed filter
      setGenEdFilter(genEdCode);
      setShowCourseSelector(true);
      setSelectedSemesterId(schedule.semesters[0]?.id || null);
      return;
    }

    // Find the next available semester (first one with less than 5 courses)
    const targetSemester = schedule.semesters.find(sem => sem.courses.length < 5) || schedule.semesters[0];

    if (targetSemester) {
      try {
        // Create a basic course object - we'll need to fetch details from API
        const plannedCourse: PlannedCourse = {
          course_id: courseId,
          name: courseId, // Will be updated when we fetch course details
          credits: '3', // Default credits
          department_code: courseId.split(' ')[0] || 'MISC'
        };

        await addCourseWithValidation(targetSemester.id, plannedCourse);
      } catch (error) {
        console.error('Error adding course from requirement:', error);
      }
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="max-w-full mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            Schedule Planner
          </h1>
          <p className="text-gray-700">
            Plan your academic journey by selecting your program and dragging courses into semesters.
          </p>
        </div>

        {/* Progress Dashboard */}
        <div className="mb-6">
          <ProgressDashboard
            selectedPrograms={selectedPrograms}
            onProgramSelect={addProgram}
            onProgramRemove={removeProgram}
          />
        </div>

        {/* Main Layout */}
        <div className="flex flex-col xl:flex-row gap-6">
          {/* Main Timeline */}
          <div className="order-2 xl:order-1 xl:w-[65%]">
            <div className="bg-white rounded-lg border shadow-sm sticky top-6 z-0">
              {/* Timeline Header */}
              <div className="px-4 md:px-6 py-4 border-b bg-gray-50">
                <h2 className="text-lg font-semibold text-gray-900">Your Academic Timeline</h2>
                <p className="text-sm text-gray-700 mt-1">
                  <span className="hidden sm:inline">Drag courses from the sidebar or use the + buttons to add courses to each semester</span>
                  <span className="sm:hidden">Tap + buttons to add courses to each semester</span>
                </p>
              </div>

              {/* Continuous Timeline */}
              <div className="p-4 md:p-6 max-h-[80vh] overflow-y-auto">
                <ContinuousTimeline onAddCourse={openCourseSelector} />
              </div>
            </div>
          </div>

          {/* Collapsible Sidebar */}
          <div className="flex-1 order-1 xl:order-2">
            <div className="xl:sticky xl:top-6 h-full">
              <CollapsibleSidebar
                selectedPrograms={selectedPrograms}
                requirementProgress={requirementProgress}
                genEdProgress={genEdProgress}
                onAddCourseFromRequirement={handleAddCourseFromRequirement}
                onStartingYearChange={setStartingYear}
                currentAcademicYear={currentAcademicYear}
              />
            </div>
          </div>
        </div>

        {/* Course Selector Modal */}
        {showCourseSelector && (
          <div className="fixed inset-0 backdrop-blur-sm bg-white/20 flex items-center justify-center z-50">
            <div
              ref={courseSelectorRef}
              className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[80vh] overflow-hidden shadow-2xl border"
            >
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold">Add Course</h2>
                <button
                  onClick={closeCourseSelector}
                  className="text-gray-700 hover:text-gray-700"
                >
                  ✕
                </button>
              </div>
              <CourseSelector
                onAddCourse={handleAddCourse}
                targetSemesterId={selectedSemesterId || undefined}
                genEdFilter={genEdFilter}
              />
            </div>
          </div>
        )}
      </div>

      <DragOverlay>
        {activeCourse ? (
          <div className="bg-gray-50 p-3 rounded border flex items-center gap-2 shadow-lg ring-2 ring-blue-500 bg-white border-blue-200">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm text-blue-900">{activeCourse.course_id}</span>
                <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                  {activeCourse.credits} credits
                </span>
              </div>
              <p className="text-xs text-blue-700 truncate">{activeCourse.name}</p>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export default function PlannerPage() {
  return (
    <ScheduleProvider>
      <PlannerContent />
    </ScheduleProvider>
  );
}