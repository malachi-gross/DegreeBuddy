// app/components/planner/CollapsibleSidebar.tsx
'use client';

import { useState, useEffect } from 'react';
import { Program } from '@/types/program';
import { ChevronLeft, ChevronRight, BookOpen, Award, CreditCard, Settings, ChevronDown, ChevronUp, Clock, Download } from 'lucide-react';
import { RequirementProgress } from '@/app/components/RequirementProgress';
import { GenEdProgress } from '@/app/components/GenEdProgress';
import { TransferCreditManager } from '@/app/components/TransferCreditManager';
import { RequirementProgress as RequirementProgressType, calculateEnhancedRequirementProgress } from '@/lib/requirementTracking';
import { useSchedule } from '@/contexts/ScheduleContext';
import { GenEdProgress as GenEdProgressType } from '@/types/gen-ed';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { courseCache } from '@/lib/courseCache';

interface CollapsibleSidebarProps {
  selectedPrograms: Program[];
  requirementProgress: RequirementProgressType[];
  genEdProgress: GenEdProgressType;
  onAddCourseFromRequirement: (courseId: string) => void;
  onStartingYearChange: (year: number) => void;
  currentAcademicYear: number;
}

type Tab = 'requirements' | 'transfer' | 'settings';

// Safe localStorage utilities for SSR compatibility
const uiStorage = {
  get: (key: string) => {
    if (typeof window === 'undefined') return null;
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : null;
    } catch {
      return null;
    }
  },
  set: (key: string, value: any) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn('Failed to save UI state to localStorage:', error);
    }
  }
};

export function CollapsibleSidebar({
  selectedPrograms,
  requirementProgress,
  genEdProgress,
  onAddCourseFromRequirement,
  onStartingYearChange,
  currentAcademicYear,
}: CollapsibleSidebarProps) {
  const { schedule, getCompletedCourses, scheduleVersions, loadScheduleVersion, deleteScheduleVersion } = useSchedule();

  // Calculate enhanced requirement progress that considers planned courses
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

  const enhancedRequirementProgress = calculateEnhancedRequirementProgress(
    selectedPrograms,
    completedCourses,
    allPlannedCourses,
    courseDetailsMap
  );
  // Initialize with defaults first to avoid hydration issues
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('requirements');
  const [genEdCollapsed, setGenEdCollapsed] = useState(false);
  const [majorReqCollapsed, setMajorReqCollapsed] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  // Load from localStorage after component mounts (client-side only)
  useEffect(() => {
    const savedCollapsed = uiStorage.get('pathfinder_sidebar_collapsed');
    const savedTab = uiStorage.get('pathfinder_active_tab');
    const savedGenEdCollapsed = uiStorage.get('pathfinder_gened_collapsed');
    const savedMajorReqCollapsed = uiStorage.get('pathfinder_major_req_collapsed');

    if (savedCollapsed !== null) setIsCollapsed(savedCollapsed);
    if (savedTab !== null) setActiveTab(savedTab);
    if (savedGenEdCollapsed !== null) setGenEdCollapsed(savedGenEdCollapsed);
    if (savedMajorReqCollapsed !== null) setMajorReqCollapsed(savedMajorReqCollapsed);

    setIsHydrated(true);
  }, []);

  // Persist UI state changes to localStorage (but only after hydration)
  useEffect(() => {
    if (isHydrated) {
      uiStorage.set('pathfinder_sidebar_collapsed', isCollapsed);
    }
  }, [isCollapsed, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      uiStorage.set('pathfinder_active_tab', activeTab);
    }
  }, [activeTab, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      uiStorage.set('pathfinder_gened_collapsed', genEdCollapsed);
    }
  }, [genEdCollapsed, isHydrated]);

  useEffect(() => {
    if (isHydrated) {
      uiStorage.set('pathfinder_major_req_collapsed', majorReqCollapsed);
    }
  }, [majorReqCollapsed, isHydrated]);

  const tabs = [
    {
      id: 'requirements' as Tab,
      label: 'Requirements',
      icon: BookOpen,
      count: selectedPrograms.length > 0 ? requirementProgress.length : genEdProgress.totalRequirements,
    },
    {
      id: 'transfer' as Tab,
      label: 'Transfer Credits',
      icon: CreditCard,
      count: null,
    },
    {
      id: 'settings' as Tab,
      label: 'Settings',
      icon: Settings,
      count: null,
    },
  ];

  return (
    <div
      className={cn(
        'bg-white border rounded-lg shadow-sm transition-all duration-300 flex flex-col',
        // Mobile: Full width when expanded, smaller when collapsed
        // Desktop: Fixed width when expanded, narrow when collapsed, full height
        'w-full h-full',
        isCollapsed ? 'xl:w-16' : 'xl:w-[500px]'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        {!isCollapsed && (
          <h2 className="text-lg font-semibold text-gray-900">Planning Tools</h2>
        )}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <ChevronLeft className="w-4 h-4 text-gray-600" />
          ) : (
            <ChevronRight className="w-4 h-4 text-gray-600" />
          )}
        </button>
      </div>

      {/* Tabs */}
      {!isCollapsed && (
        <div className="flex border-b">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex-1 flex items-center justify-center gap-2 py-3 px-2 text-sm font-medium transition-colors relative',
                  activeTab === tab.id
                    ? 'text-blue-600 bg-blue-50 border-b-2 border-blue-600'
                    : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                )}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        {isCollapsed ? (
          // Collapsed state - show icons only
          <div className="p-2 space-y-2 flex flex-col items-center">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setIsCollapsed(false);
                  }}
                  className={cn(
                    'p-3 rounded-lg transition-colors relative flex items-center justify-center',
                    activeTab === tab.id
                      ? 'bg-blue-100 text-blue-600'
                      : 'hover:bg-gray-100 text-gray-700'
                  )}
                  title={tab.label}
                >
                  <Icon className="w-5 h-5" />
                </button>
              );
            })}
          </div>
        ) : (
          // Expanded content
          <div className="h-full overflow-y-auto">
            {activeTab === 'requirements' && (
              <div className="p-4 space-y-6">
                {/* General Education Requirements */}
                <div className="border rounded-lg">
                  <button
                    onClick={() => setGenEdCollapsed(!genEdCollapsed)}
                    className="w-full flex items-center justify-between p-4 text-left hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-purple-600" />
                      <h3 className="font-semibold text-gray-900">General Education</h3>
                    </div>
                    {genEdCollapsed ? (
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-gray-400" />
                    )}
                  </button>
                  {!genEdCollapsed && (
                    <div className="border-t">
                      <GenEdProgress
                        progress={genEdProgress}
                        onAddCourse={onAddCourseFromRequirement}
                      />
                    </div>
                  )}
                </div>

                {/* Program Requirements */}
                <div className="border rounded-lg">
                  <button
                    onClick={() => setMajorReqCollapsed(!majorReqCollapsed)}
                    className="w-full flex items-center justify-between p-4 text-left hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Award className="w-5 h-5 text-green-600" />
                      <h3 className="font-semibold text-gray-900">Program Requirements</h3>
                    </div>
                    {majorReqCollapsed ? (
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-gray-400" />
                    )}
                  </button>
                  {!majorReqCollapsed && (
                    <div className="border-t">
                      {selectedPrograms.length > 0 ? (
                        <RequirementProgress
                          programs={selectedPrograms}
                          progress={enhancedRequirementProgress}
                          onAddCourse={onAddCourseFromRequirement}
                        />
                      ) : (
                        <div className="bg-gray-50 p-6 text-center">
                          <Award className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                          <p className="text-gray-700 text-sm">
                            Select your major in the dashboard above to see program requirements
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'transfer' && (
              <div className="p-4">
                <TransferCreditManager />
              </div>
            )}

            {activeTab === 'settings' && (
              <div className="p-4 space-y-6">
                {/* Starting Year Selection */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Academic Timeline</h3>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Starting Year (Fall Semester)
                    </label>
                    <select
                      value={currentAcademicYear}
                      onChange={(e) => onStartingYearChange(parseInt(e.target.value))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {Array.from({ length: 10 }, (_, i) => {
                        const year = currentAcademicYear - 2 + i;
                        return (
                          <option key={year} value={year}>
                            {year} (Expected Graduation: {year + 4})
                          </option>
                        );
                      })}
                    </select>
                    <p className="text-sm text-gray-700 mt-1">
                      This will generate your 4-year plan. You can add more semesters if needed.
                    </p>
                  </div>
                </div>

                {/* Additional Settings */}
                <div>
                  <h4 className="text-sm font-medium text-gray-900 mb-3">Preferences</h4>
                  <div className="space-y-3">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        defaultChecked
                      />
                      <span className="ml-2 text-sm text-gray-700">
                        Show prerequisite warnings
                      </span>
                    </label>
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        defaultChecked
                      />
                      <span className="ml-2 text-sm text-gray-700">
                        Auto-expand current semester
                      </span>
                    </label>
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="ml-2 text-sm text-gray-700">
                        Include summer sessions by default
                      </span>
                    </label>
                  </div>
                </div>

                {/* Recent Saved Versions */}
                {scheduleVersions.length > 0 && (
                  <div className="border-t pt-6">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Saved Versions</h3>
                    <div className="space-y-2">
                      {scheduleVersions.slice(0, 3).map((version) => {
                        const totalCourses = version.scheduleData.schedule.semesters.reduce(
                          (sum, sem) => sum + sem.courses.length,
                          0
                        );
                        const formatDate = (date: Date) => {
                          return new Intl.DateTimeFormat('en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          }).format(date);
                        };

                        return (
                          <div
                            key={version.id}
                            className="p-3 border rounded-lg hover:border-blue-300 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div className="flex-1 min-w-0">
                                <h4 className="text-sm font-medium text-gray-900 truncate">
                                  {version.name}
                                </h4>
                                <div className="flex items-center gap-2 text-xs text-gray-700 mt-1">
                                  <Clock className="w-3 h-3" />
                                  <span>{formatDate(version.savedAt)}</span>
                                  <span>•</span>
                                  <span>{totalCourses} courses</span>
                                </div>
                              </div>
                              <button
                                onClick={() => {
                                  if (confirm(`Load "${version.name}"? This will replace your current schedule.`)) {
                                    loadScheduleVersion(version.id);
                                  }
                                }}
                                className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
                              >
                                Load
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {scheduleVersions.length > 3 && (
                      <p className="text-sm text-gray-700 mt-3 text-center">
                        {scheduleVersions.length - 3} more version{scheduleVersions.length - 3 > 1 ? 's' : ''} available in History
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}