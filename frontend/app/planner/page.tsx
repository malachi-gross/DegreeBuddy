// app/planner/page.tsx
'use client';

import { useState } from 'react';
import { Save, History, Trash2, Download } from 'lucide-react';
import { ScheduleProvider, useSchedule } from '@/contexts/ScheduleContext';
import { ContinuousTimeline } from '@/app/components/planner/ContinuousTimeline';
import { ProgressDashboard } from '@/app/components/planner/ProgressDashboard';
import { CollapsibleSidebar } from '@/app/components/planner/CollapsibleSidebar';
import { CourseCard } from '@/app/components/planner/CourseCard';
import { CourseSelector } from '@/app/components/planner/CourseSearch';
import { VersionHistory } from '@/app/components/planner/VersionHistory';
import { CourseInfoModal } from '@/app/components/planner/CourseInfoModal';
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
    getLastSemester,
    saveScheduleVersion,
    scheduleVersions,
    clearSchedule,
  } = useSchedule();
  const [showCourseSelector, setShowCourseSelector] = useState(false);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string | null>(null);
  const [genEdFilter, setGenEdFilter] = useState<string | undefined>(undefined);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDescription, setSaveDescription] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);

  // Handle clicking outside the modals to close them
  const closeCourseSelector = () => {
    setShowCourseSelector(false);
    setGenEdFilter(undefined);
  };

  const closeSaveDialog = () => {
    setShowSaveDialog(false);
    setSaveName('');
    setSaveDescription('');
  };

  const closeVersionHistory = () => {
    setShowVersionHistory(false);
  };

  const closeCourseInfo = () => {
    setSelectedCourseId(null);
  };

  const handleCourseClick = (courseId: string) => {
    setSelectedCourseId(courseId);
  };

  const courseSelectorRef = useClickOutside<HTMLDivElement>(closeCourseSelector, showCourseSelector);
  const saveDialogRef = useClickOutside<HTMLDivElement>(closeSaveDialog, showSaveDialog);
  const versionHistoryRef = useClickOutside<HTMLDivElement>(closeVersionHistory, showVersionHistory);

  const completedCourses = getCompletedCourses();
  const requirementProgress = calculateRequirementProgress(selectedPrograms, completedCourses);
  const currentAcademicYear = schedule.semesters.length > 0 ? schedule.semesters[0].year : getCurrentAcademicYear();
  const { genEdProgress } = useGenEdRequirements(completedCourses, currentAcademicYear);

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

  const handleSaveSchedule = () => {
    if (saveName.trim()) {
      saveScheduleVersion(saveName.trim(), saveDescription.trim() || undefined);
      setSaveName('');
      setSaveDescription('');
      setShowSaveDialog(false);
    }
  };

  const handleClearSchedule = () => {
    const totalCourses = schedule.semesters.reduce((sum, sem) => sum + sem.courses.length, 0);
    if (totalCourses === 0) {
      alert('Your schedule is already empty.');
      return;
    }

    if (confirm(`Are you sure you want to clear all courses from your schedule? This will remove ${totalCourses} course${totalCourses > 1 ? 's' : ''}. This action cannot be undone.`)) {
      clearSchedule();
    }
  };

  const handleExportSchedule = () => {
    const totalCourses = schedule.semesters.reduce((sum, sem) => sum + sem.courses.length, 0);
    if (totalCourses === 0) {
      alert('Your schedule is empty. Add some courses before exporting.');
      return;
    }

    // Create a formatted text version of the schedule
    let exportText = `Academic Schedule Plan\n`;
    exportText += `Generated: ${new Date().toLocaleDateString()}\n`;
    exportText += `\n${'='.repeat(60)}\n\n`;

    if (selectedPrograms.length > 0) {
      exportText += `Programs:\n`;
      selectedPrograms.forEach(program => {
        exportText += `  • ${program.name} (${program.program_type})\n`;
      });
      exportText += `\n`;
    }

    const totalCredits = schedule.semesters.reduce((sum, sem) =>
      sum + sem.courses.reduce((semSum, course) => semSum + (parseInt(course.credits) || 0), 0), 0
    );

    exportText += `Summary:\n`;
    exportText += `  Total Courses: ${totalCourses}\n`;
    exportText += `  Total Credits: ${totalCredits}\n`;
    exportText += `  Semesters: ${schedule.semesters.filter(s => s.courses.length > 0).length}\n`;
    exportText += `\n${'='.repeat(60)}\n\n`;

    // Add semester details
    schedule.semesters.forEach(semester => {
      if (semester.courses.length > 0) {
        const semesterCredits = semester.courses.reduce((sum, course) =>
          sum + (parseInt(course.credits) || 0), 0
        );

        exportText += `${semester.term} ${semester.year} (${semester.courses.length} courses, ${semesterCredits} credits)\n`;
        exportText += `${'-'.repeat(50)}\n`;

        semester.courses.forEach(course => {
          exportText += `  ${course.course_id} - ${course.name}\n`;
          exportText += `    Credits: ${course.credits || 'N/A'}\n`;
          if (course.warnings && course.warnings.length > 0) {
            exportText += `    ⚠️  ${course.warnings.join(', ')}\n`;
          }
        });

        exportText += `\n`;
      }
    });

    // Create and download the file
    const blob = new Blob([exportText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `academic-schedule-${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-full mx-auto px-4 py-6">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Schedule Planner
        </h1>
        <p className="text-gray-700">
          Plan your academic journey by selecting your program and adding courses to semesters.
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
        <div className="flex-1 order-2 xl:order-1">
          <div className="bg-white rounded-lg border shadow-sm sticky top-6 z-0">
            {/* Timeline Header */}
            <div className="px-4 md:px-6 py-4 border-b bg-gray-50">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h2 className="text-lg font-semibold text-gray-900">Your Academic Timeline</h2>
                  <p className="text-sm text-gray-700 mt-1">
                    Use the + buttons to add courses to each semester
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportSchedule}
                    className="flex items-center gap-2 px-3 py-2 bg-white hover:bg-gray-50 text-gray-900 rounded-lg transition-colors border border-gray-300"
                    title="Export schedule as text file"
                  >
                    <Download className="w-4 h-4" />
                    <span className="hidden sm:inline">Export</span>
                  </button>
                  <button
                    onClick={handleClearSchedule}
                    className="flex items-center gap-2 px-3 py-2 bg-white hover:bg-red-50 text-red-600 rounded-lg transition-colors border border-red-200"
                    title="Clear all courses from schedule"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Clear</span>
                  </button>
                  <button
                    onClick={() => setShowVersionHistory(true)}
                    className="flex items-center gap-2 px-3 py-2 bg-white hover:bg-gray-50 text-gray-900 rounded-lg transition-colors border border-gray-300"
                    title="View saved versions"
                  >
                    <History className="w-4 h-4" />
                    <span className="hidden sm:inline">History</span>
                    {scheduleVersions.length > 0 && (
                      <span className="bg-blue-600 text-white text-xs rounded-full px-2 py-0.5">
                        {scheduleVersions.length}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => setShowSaveDialog(true)}
                    className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                    title="Save current schedule"
                  >
                    <Save className="w-4 h-4" />
                    <span className="hidden sm:inline">Save</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Continuous Timeline */}
            <div className="p-4 md:p-6 max-h-[80vh] overflow-y-auto">
              <ContinuousTimeline
                onAddCourse={openCourseSelector}
                onCourseClick={handleCourseClick}
              />
            </div>
          </div>
        </div>

        {/* Collapsible Sidebar */}
        <div className="order-1 xl:order-2 xl:w-auto">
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

      {/* Save Schedule Dialog */}
      {showSaveDialog && (
        <div className="fixed inset-0 backdrop-blur-sm bg-black/30 flex items-center justify-center z-50">
          <div ref={saveDialogRef} className="bg-white rounded-lg shadow-2xl p-6 w-full max-w-md mx-4 border">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Save Schedule</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Version Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveSchedule();
                    if (e.key === 'Escape') setShowSaveDialog(false);
                  }}
                  placeholder="e.g., Fall 2024 Plan"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Description (optional)
                </label>
                <textarea
                  value={saveDescription}
                  onChange={(e) => setSaveDescription(e.target.value)}
                  placeholder="Add notes about this version..."
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
            </div>
            <div className="flex items-center gap-3 justify-end mt-6">
              <button
                onClick={closeSaveDialog}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveSchedule}
                disabled={!saveName.trim()}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {showVersionHistory && (
        <VersionHistory ref={versionHistoryRef} onClose={closeVersionHistory} />
      )}

      {/* Course Info Modal */}
      {selectedCourseId && (
        <CourseInfoModal courseId={selectedCourseId} onClose={closeCourseInfo} />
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