// app/planner/page.tsx
'use client';

import { useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, closestCenter } from '@dnd-kit/core';
import { Plus, Save, Download, Calendar } from 'lucide-react';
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

function PlannerContent() {
  const { schedule, selectedPrograms, addSemester, moveCourse, addCourseWithValidation, addProgram, removeProgram, getCompletedCourses } = useSchedule();
  const [showCourseSelector, setShowCourseSelector] = useState(false);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string | null>(null);
  const [activeCourse, setActiveCourse] = useState<PlannedCourse | null>(null);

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
  };

  const openCourseSelector = (semesterId: string) => {
    setSelectedSemesterId(semesterId);
    setShowCourseSelector(true);
  };

  const handleAddCourseFromRequirement = (courseId: string) => {
    // For now, just open the course selector - in a real app you'd add the course directly
    // This could be enhanced to auto-add to the next available semester
    console.log('Adding course from requirement:', courseId);
  };

  return (
    <div className="max-w-full mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">
          Schedule Planner
        </h1>
        <p className="text-gray-600 mb-6">
          Plan your academic journey by selecting your program and dragging courses into semesters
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
              <div className="grid md:grid-cols-2 gap-4 mb-6">
                {schedule.semesters.map((semester) => (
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

              <DragOverlay>
                {activeCourse ? (
                  <div className="shadow-lg">
                    <CourseCard course={activeCourse} semesterId="" />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>

            {/* Add Semester Button */}
            <button
              onClick={addSemester}
              className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors flex items-center gap-2"
            >
              <Calendar className="w-4 h-4" />
              Add Semester
            </button>
          </div>
        </div>
      </div>

      {/* Course Selector Modal */}
      {showCourseSelector && (
        <div className="fixed inset-0 backdrop-blur-sm bg-white/20 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[80vh] overflow-hidden shadow-2xl border">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold">Add Course</h2>
              <button
                onClick={() => setShowCourseSelector(false)}
                className="text-gray-500 hover:text-gray-700"
              >
                ✕
              </button>
            </div>
            <CourseSelector
              onAddCourse={handleAddCourse}
              targetSemesterId={selectedSemesterId || undefined}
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