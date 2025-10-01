// app/components/planner/ProgressDashboard.tsx
'use client';

import { Program } from '@/types/program';
import { useSchedule } from '@/contexts/ScheduleContext';
import { ProgramSelector } from '@/app/components/ProgramSelector';
import { GraduationCap, BookOpen, Award, Save, Download, Target } from 'lucide-react';
import { calculateRequirementProgress, calculateEnhancedRequirementProgress } from '@/lib/requirementTracking';
import { useGenEdRequirements } from '@/lib/useGenEdRequirements';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { courseCache } from '@/lib/courseCache';

interface ProgressDashboardProps {
  selectedPrograms: Program[];
  onProgramSelect: (program: Program) => void;
  onProgramRemove: (programId: string) => void;
}

export function ProgressDashboard({
  selectedPrograms,
  onProgramSelect,
  onProgramRemove,
}: ProgressDashboardProps) {
  const { schedule, transferCredits, getCompletedCourses, getCurrentAcademicYear } = useSchedule();

  // Calculate credit progress
  const targetCredits = 120;
  const transferCreditTotal = transferCredits
    .filter(credit => credit.type === 'transfer')
    .reduce((sum, credit) => sum + credit.credits, 0);

  const scheduledCredits = schedule.semesters.reduce((total, semester) => {
    return total + semester.courses.reduce((semTotal, course) => {
      return semTotal + (parseInt(course.credits) || 0);
    }, 0);
  }, 0);

  const totalCredits = transferCreditTotal + scheduledCredits;
  const creditProgress = Math.min((totalCredits / targetCredits) * 100, 100);

  // Calculate program progress using enhanced evaluation
  const completedCourses = getCompletedCourses();
  const allPlannedCourses = schedule.semesters.flatMap(sem => sem.courses);

  // Fetch course details for all courses in the schedule
  const allCourseIds = Array.from(new Set([
    ...completedCourses,
    ...allPlannedCourses.map(c => c.course_id)
  ]));

  const { data: courseDetailsMap } = useQuery({
    queryKey: ['course-details-map', allCourseIds],
    queryFn: async () => {
      return await courseCache.getMultipleCourses(allCourseIds);
    },
    enabled: allCourseIds.length > 0,
  });

  const requirementProgress = calculateEnhancedRequirementProgress(
    selectedPrograms,
    completedCourses,
    allPlannedCourses,
    courseDetailsMap
  );

  // Calculate overall program progress percentage
  const programProgress = selectedPrograms.length > 0 && requirementProgress.length > 0
    ? requirementProgress.reduce((total, section) => {
        const sectionProgress = section.totalRequirements > 0
          ? (section.completedRequirements / section.totalRequirements) * 100
          : 0;
        return total + sectionProgress;
      }, 0) / requirementProgress.length
    : 0;

  // Calculate gen ed progress
  const currentAcademicYear = schedule.semesters.length > 0 ? schedule.semesters[0].year : getCurrentAcademicYear();
  const { genEdProgress } = useGenEdRequirements(completedCourses, currentAcademicYear);
  const genEdPercentage = genEdProgress.totalRequirements > 0
    ? (genEdProgress.completedRequirements / genEdProgress.totalRequirements) * 100
    : 0;

  return (
    <div className="bg-white rounded-lg border shadow-sm">
      {/* Header */}
      <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Program Selection */}
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Academic Programs</h2>
            <div className="max-w-md">
              <ProgramSelector
                selectedPrograms={selectedPrograms}
                onProgramSelect={onProgramSelect}
                onProgramRemove={onProgramRemove}
                maxSelections={3}
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 flex-shrink-0">
            <button className="px-4 py-2 bg-white border rounded-lg hover:bg-gray-50 flex items-center gap-2 text-sm">
              <Save className="w-4 h-4" />
              Save Schedule
            </button>
            <button className="px-4 py-2 bg-white border rounded-lg hover:bg-gray-50 flex items-center gap-2 text-sm">
              <Download className="w-4 h-4" />
              Export
            </button>
          </div>
        </div>
      </div>

      {/* Progress Metrics */}
      <div className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Credits Progress */}
          <div className="flex items-center space-x-4 group hover:bg-blue-50 p-3 rounded-lg transition-colors">
            <div className="flex-shrink-0">
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center group-hover:bg-blue-200 transition-colors">
                <GraduationCap className="w-6 h-6 text-blue-600" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1">
                <p className="text-sm font-medium text-gray-900">Credits</p>
                <p className="text-sm text-gray-700">{totalCredits}/{targetCredits}</p>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${creditProgress}%` }}
                />
              </div>
              <p className="text-xs text-gray-700 mt-1">
                {Math.max(targetCredits - totalCredits, 0)} remaining
              </p>
            </div>
          </div>

          {/* Program Progress */}
          <div className="flex items-center space-x-4 group hover:bg-green-50 p-3 rounded-lg transition-colors">
            <div className="flex-shrink-0">
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center group-hover:bg-green-200 transition-colors">
                <Award className="w-6 h-6 text-green-600" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1">
                <p className="text-sm font-medium text-gray-900">Major Requirements</p>
                <p className="text-sm text-gray-700">{Math.round(programProgress)}%</p>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className={cn(
                    "h-2 rounded-full transition-all duration-300",
                    selectedPrograms.length > 0 ? "bg-green-500" : "bg-gray-300"
                  )}
                  style={{ width: `${programProgress}%` }}
                />
              </div>
              <p className="text-xs text-gray-700 mt-1">
                {selectedPrograms.length === 0 ? 'Select a program' : `${selectedPrograms.length} program${selectedPrograms.length !== 1 ? 's' : ''} selected`}
              </p>
            </div>
          </div>

          {/* Gen Ed Progress */}
          <div className="flex items-center space-x-4 group hover:bg-purple-50 p-3 rounded-lg transition-colors">
            <div className="flex-shrink-0">
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center group-hover:bg-purple-200 transition-colors">
                <BookOpen className="w-6 h-6 text-purple-600" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1">
                <p className="text-sm font-medium text-gray-900">General Education</p>
                <p className="text-sm text-gray-700">{Math.round(genEdPercentage)}%</p>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-purple-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${genEdPercentage}%` }}
                />
              </div>
              <p className="text-xs text-gray-700 mt-1">
                {genEdProgress.completedRequirements}/{genEdProgress.totalRequirements} completed
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}