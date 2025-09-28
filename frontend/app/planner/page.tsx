// app/planner/page.tsx
'use client';

import { useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, closestCenter } from '@dnd-kit/core';
import { Plus, Save, Download, Calendar, CalendarDays } from 'lucide-react';
import { ScheduleProvider, useSchedule } from '@/contexts/ScheduleContext';
import { SemesterCard } from '@/app/components/planner/SemesterCard';
import { CourseCard } from '@/app/components/planner/CourseCard';
import { CourseSelector } from '@/app/components/planner/CourseSearch';
import { ProgramSelector } from '@/app/components/ProgramSelector';
import { RequirementProgress } from '@/app/components/RequirementProgress';
import { GenEdProgress } from '@/app/components/GenEdProgress';
import { CreditTracker } from '@/app/components/CreditTracker';
import { TransferCreditManager } from '@/app/components/TransferCreditManager';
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

  // Handle clicking outside the course selector modal to close it
  const closeCourseSelector = () => {
    setShowCourseSelector(false);
    setGenEdFilter(undefined);
  };

  const courseSelectorRef = useClickOutside<HTMLDivElement>(closeCourseSelector, showCourseSelector);

  const completedCourses = getCompletedCourses();
  const requirementProgress = calculateRequirementProgress(selectedPrograms, completedCourses);
  const { genEdProgress } = useGenEdRequirements(completedCourses);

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

    if (!over || !active.data.current || !over.data.current) return;

    const activeData = active.data.current;
    const overData = over.data.current;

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
    <div className="max-w-full mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">
          Schedule Planner
        </h1>
        <p className="text-gray-600 mb-6">
          Plan your academic journey by selecting your program and dragging courses into semesters.
          You can drag required courses directly from the requirements panel into your schedule.
        </p>

        {/* Program Selection */}
        <div className="bg-white p-6 rounded-lg border mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Academic Programs</h2>
          <ProgramSelector
            selectedPrograms={selectedPrograms}
            onProgramSelect={addProgram}
            onProgramRemove={removeProgram}
            maxSelections={3}
          />
        </div>

        {/* Starting Year Selection */}
        <div className="bg-white p-6 rounded-lg border mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Academic Timeline</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Starting Year (Fall Semester)
              </label>
              <select
                value={schedule.semesters.length > 0 ? schedule.semesters[0].year : getCurrentAcademicYear()}
                onChange={(e) => setStartingYear(parseInt(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {Array.from({ length: 10 }, (_, i) => {
                  const year = getCurrentAcademicYear() - 2 + i;
                  return (
                    <option key={year} value={year}>
                      {year} (Expected Graduation: {year + 4})
                    </option>
                  );
                })}
              </select>
              <p className="text-sm text-gray-500 mt-1">
                This will generate 8 semesters (Fall/Spring) for 4 years. You can add more semesters if needed.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Requirements Panel */}
        <div className="lg:col-span-1">
          <div className="sticky top-4 space-y-6">
            {/* Credit Tracker */}
            <CreditTracker />

            {/* Transfer Credits */}
            <TransferCreditManager />

            {/* General Education Requirements */}
            <div>
              <GenEdProgress
                progress={genEdProgress}
                onAddCourse={handleAddCourseFromRequirement}
              />
            </div>

            {/* Program Requirements */}
            {selectedPrograms.length > 0 ? (
              <div>
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Program Requirements</h2>
                <RequirementProgress
                  programs={selectedPrograms}
                  progress={requirementProgress}
                  onAddCourse={handleAddCourseFromRequirement}
                />
              </div>
            ) : (
              <div className="bg-gray-50 p-6 rounded-lg border-2 border-dashed border-gray-300 text-center">
                <p className="text-gray-600">Select a program to see program-specific requirements</p>
              </div>
            )}
          </div>
        </div>

        {/* Schedule Panel */}
        <div className="lg:col-span-2">
          <div className="space-y-6">
            <h2 className="text-xl font-semibold text-gray-900">Schedule</h2>

            {/* Schedule Overview */}
            <div className="bg-blue-50 p-4 rounded-lg">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-gray-900">{schedule.name}</h3>
                  <p className="text-sm text-gray-600">
                    {schedule.semesters.length} semesters •
                    {schedule.semesters.reduce((total, sem) => total + sem.courses.length, 0)} courses
                  </p>
                </div>
                <div className="flex gap-2">
                  <button className="px-4 py-2 bg-white border rounded-lg hover:bg-gray-50 flex items-center gap-2">
                    <Save className="w-4 h-4" />
                    Save Schedule
                  </button>
                  <button className="px-4 py-2 bg-white border rounded-lg hover:bg-gray-50 flex items-center gap-2">
                    <Download className="w-4 h-4" />
                    Export
                  </button>
                </div>
              </div>
            </div>

            {/* Semesters Grid */}
            <DndContext
              collisionDetection={closestCenter}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <div className="space-y-8">
                {/* Group semesters by academic year */}
                {Array.from(new Set(schedule.semesters.map(s => {
                  // Academic year grouping logic:
                  // Fall 2024 -> 2024 academic year
                  // Spring 2025 -> 2024 academic year (2024-2025)
                  // Summer I/II 2025 -> 2024 academic year (2024-2025)
                  if (s.term === 'Spring' || s.term === 'Summer I' || s.term === 'Summer II') {
                    return s.year - 1;
                  } else {
                    return s.year;
                  }
                }))).sort().map(academicYear => {
                  const yearSemesters = schedule.semesters.filter(s => {
                    if (s.term === 'Spring' || s.term === 'Summer I' || s.term === 'Summer II') {
                      return s.year - 1 === academicYear;
                    } else {
                      return s.year === academicYear;
                    }
                  }).sort((a, b) => {
                    const termOrder = { 'Fall': 1, 'Spring': 2, 'Summer I': 3, 'Summer II': 4 };
                    return (termOrder[a.term] || 0) - (termOrder[b.term] || 0);
                  });

                  const fallYear = academicYear;
                  const springYear = academicYear + 1;
                  // Summer sessions are in the same calendar year as the spring semester
                  const hasSummerI = schedule.semesters.some(s => s.term === 'Summer I' && s.year === springYear);
                  const hasSummerII = schedule.semesters.some(s => s.term === 'Summer II' && s.year === springYear);

                  return (
                    <div key={academicYear} className="space-y-4">
                      <h3 className="text-xl font-semibold text-gray-900 border-b pb-2">
                        Academic Year {academicYear}-{academicYear + 1}
                      </h3>

                      <div className="grid md:grid-cols-2 gap-4">
                        {yearSemesters.map((semester) => (
                          <div key={semester.id}>
                            <SemesterCard semester={semester} />
                            <button
                              onClick={() => openCourseSelector(semester.id)}
                              className="w-full mt-2 py-2 border-2 border-dashed border-gray-300 rounded-lg text-gray-600 hover:border-blue-500 hover:text-blue-600 transition-colors flex items-center justify-center gap-2"
                            >
                              <Plus className="w-4 h-4" />
                              Add Course
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Summer Session Controls */}
                      <div className="flex gap-2 justify-center pt-2">
                        {!hasSummerI && (
                          <button
                            onClick={() => addSummerSemester(springYear, 'Summer I')}
                            className="px-4 py-2 text-sm bg-orange-100 text-orange-700 border border-orange-300 rounded-lg hover:bg-orange-200 transition-colors flex items-center gap-2"
                          >
                            <CalendarDays className="w-4 h-4" />
                            Add Summer I {springYear}
                          </button>
                        )}
                        {!hasSummerII && (
                          <button
                            onClick={() => addSummerSemester(springYear, 'Summer II')}
                            className="px-4 py-2 text-sm bg-orange-100 text-orange-700 border border-orange-300 rounded-lg hover:bg-orange-200 transition-colors flex items-center gap-2"
                          >
                            <CalendarDays className="w-4 h-4" />
                            Add Summer II {springYear}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Add Additional Semester */}
                <div className="mt-8 text-center">
                  <div className="bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-2">
                      Need More Time?
                    </h3>
                    <p className="text-gray-600 mb-4">
                      Add additional semesters for extended study, gap semesters, or graduate programs
                    </p>
                    <button
                      onClick={addNextSemester}
                      className="px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors flex items-center gap-2 mx-auto"
                    >
                      <Calendar className="w-5 h-5" />
                      Add Next Semester
                      {getLastSemester() && (
                        <span className="text-blue-100">
                          ({getLastSemester()?.term === 'Fall' ? 'Spring' : 'Fall'} {
                            getLastSemester()?.term === 'Fall'
                              ? getLastSemester()!.year + 1
                              : getLastSemester()!.year
                          })
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <DragOverlay>
                {activeCourse ? (
                  <div className="shadow-lg ring-2 ring-blue-500 bg-white rounded-lg p-3 border-2 border-blue-200">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-blue-900">{activeCourse.course_id}</span>
                      <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                        {activeCourse.credits} credits
                      </span>
                    </div>
                    <div className="text-sm text-blue-700 truncate">
                      {activeCourse.name}
                    </div>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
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
                className="text-gray-500 hover:text-gray-700"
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
  );
}

export default function PlannerPage() {
  return (
    <ScheduleProvider>
      <PlannerContent />
    </ScheduleProvider>
  );
}