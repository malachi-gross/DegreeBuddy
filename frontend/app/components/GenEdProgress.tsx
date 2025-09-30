'use client';

import { GraduationCap, CheckCircle, Circle, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { GenEdProgress as GenEdProgressType, GenEdRequirement } from '@/types/gen-ed';

// Safe localStorage utilities for SSR compatibility
const genEdStorage = {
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
      console.warn('Failed to save GenEd state to localStorage:', error);
    }
  }
};

interface GenEdProgressProps {
  progress: GenEdProgressType;
  onAddCourse?: (courseId: string) => void;
}

export function GenEdProgress({ progress, onAddCourse }: GenEdProgressProps) {
  // Initialize with defaults first to avoid hydration issues
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(['First-Year Foundations']));
  const [isHydrated, setIsHydrated] = useState(false);

  // Load from localStorage after component mounts (client-side only)
  useEffect(() => {
    const saved = genEdStorage.get('pathfinder_gened_expanded_groups');
    if (saved) {
      setExpandedGroups(new Set(saved));
    }
    setIsHydrated(true);
  }, []);

  // Persist expanded groups to localStorage (but only after hydration)
  useEffect(() => {
    if (isHydrated) {
      genEdStorage.set('pathfinder_gened_expanded_groups', Array.from(expandedGroups));
    }
  }, [expandedGroups, isHydrated]);

  const toggleGroup = (groupName: string) => {
    const newExpanded = new Set(expandedGroups);
    if (newExpanded.has(groupName)) {
      newExpanded.delete(groupName);
    } else {
      newExpanded.add(groupName);
    }
    setExpandedGroups(newExpanded);
  };

  if (progress.totalRequirements === 0) {
    return (
      <div className="bg-white p-6 rounded-lg border">
        <div className="text-center py-8">
          <GraduationCap className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            General Education Requirements
          </h3>
          <p className="text-gray-700">
            Loading requirements...
          </p>
        </div>
      </div>
    );
  }

  const progressPercentage = progress.totalRequirements > 0
    ? (progress.completedRequirements / progress.totalRequirements) * 100
    : 0;

  // Define the group order
  const groupOrder = [
    'First-Year Foundations',
    'Focus Capacities',
    'Reflection and Integration',
    'Additional Requirements'
  ];

  return (
    <div className="bg-white p-6 rounded-lg border">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <GraduationCap className="w-6 h-6 text-green-600" />
          <div>
            <h3 className="font-semibold text-gray-900">General Education</h3>
            <p className="text-sm text-gray-700">University Requirements</p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-gray-900">
            {Math.round(progressPercentage)}%
          </div>
          <div className="text-sm text-gray-700">
            {progress.completedRequirements} of {progress.totalRequirements} requirements
          </div>
        </div>
      </div>

      <div className="w-full bg-gray-200 rounded-full h-2 mb-6">
        <div
          className="h-2 rounded-full transition-all duration-300 bg-green-600"
          style={{ width: `${progressPercentage}%` }}
        />
      </div>

      <div className="space-y-4">
        {groupOrder.map((groupName) => {
          const groupRequirements = progress.groupedCategories[groupName] || [];
          if (groupRequirements.length === 0) return null;

          const isExpanded = expandedGroups.has(groupName);
          const groupCompleted = groupRequirements.filter(req => req.isCompleted).length;
          const groupTotal = groupRequirements.length;

          return (
            <div key={groupName} className="border-l-4 border-green-200 pl-4">
              <button
                onClick={() => toggleGroup(groupName)}
                className="w-full flex items-center justify-between mb-2 text-left hover:bg-gray-50 p-2 rounded -ml-2"
              >
                <div className="flex items-center gap-2">
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-gray-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-gray-400" />
                  )}
                  <h4 className="font-medium text-gray-900">{groupName}</h4>
                </div>
                <span className="text-sm text-gray-700">
                  {groupCompleted}/{groupTotal}
                </span>
              </button>

              {isExpanded && (
                <div className="space-y-3 ml-6">
                  {groupRequirements.map((requirement) => (
                    <GenEdRequirementItem
                      key={requirement.id}
                      requirement={requirement}
                      onAddCourse={onAddCourse}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface GenEdRequirementItemProps {
  requirement: GenEdRequirement;
  onAddCourse?: (courseId: string) => void;
}

function GenEdRequirementItem({ requirement, onAddCourse }: GenEdRequirementItemProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {requirement.isCompleted ? (
          <CheckCircle className="w-4 h-4 text-green-600" />
        ) : (
          <Circle className="w-4 h-4 text-gray-400" />
        )}
        <span className={cn(
          'text-sm font-medium',
          requirement.isCompleted ? 'text-gray-900' : 'text-gray-700'
        )}>
          {requirement.categoryName}
        </span>
        {requirement.isConflicted && (
          <span className="text-xs bg-orange-100 text-orange-700 px-2 py-1 rounded" title="Course could fulfill other FC requirements">
            Multi-FC
          </span>
        )}
      </div>

      {/* Show assigned course (not all fulfilling courses) */}
      {requirement.assignedCourse && (
        <div className="ml-6 space-y-1">
          <div className="text-xs text-green-600">
            Fulfilled by: {requirement.assignedCourse}
          </div>
          {requirement.isConflicted && requirement.conflictingRequirements && requirement.conflictingRequirements.length > 0 && (
            <div className="text-xs text-orange-600">
              Could also fulfill: {requirement.conflictingRequirements.join(', ')}
            </div>
          )}
        </div>
      )}

      {/* Show unfulfilled courses for FC requirements */}
      {!requirement.isCompleted && requirement.fulfillingCourses.length > 0 && requirement.categoryCode.startsWith('FC-') && (
        <div className="ml-6 space-y-1">
          <div className="text-xs text-gray-700">
            Available courses (assigned elsewhere):
          </div>
          <div className="text-xs text-gray-400">
            {requirement.fulfillingCourses.join(', ')}
          </div>
        </div>
      )}

      {!requirement.isCompleted && onAddCourse && (
        <div className="ml-6 flex items-center justify-between">
          <div className="text-xs text-gray-700">
            <p>{requirement.categoryCode}</p>
          </div>
          {requirement.categoryCode === 'FY-SEMINAR/FY-LAUNCH' ? (
            <div className="flex gap-1">
              <button
                onClick={() => onAddCourse('search:FY-SEMINAR')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for FY-SEMINAR courses"
              >
                Search Seminars
              </button>
              <button
                onClick={() => onAddCourse('search:FY-LAUNCH')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for FY-LAUNCH courses"
              >
                Search Launch
              </button>
            </div>
          ) : requirement.categoryCode === 'HIGH-IMPACT' ? (
            <div className="flex gap-1 flex-wrap">
              <button
                onClick={() => onAddCourse('search:HI-INTERN')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for Internship courses"
              >
                Internship
              </button>
              <button
                onClick={() => onAddCourse('search:HI-SERVICE')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for Public Service courses"
              >
                Service
              </button>
              <button
                onClick={() => onAddCourse('search:HI-PERFORM')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for Performance courses"
              >
                Performance
              </button>
              <button
                onClick={() => onAddCourse('search:HI-LEARNTA')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for Learning Assistant courses"
              >
                Learning Assistant
              </button>
              <button
                onClick={() => onAddCourse('search:HI-GENERAL')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for General High-Impact courses"
              >
                General HI
              </button>
              <button
                onClick={() => onAddCourse('search:HI-COIL')}
                className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
                title="Search for COIL courses"
              >
                COIL
              </button>
              <button
                onClick={() => onAddCourse('search:RESEARCH')}
                className="px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors"
                title="Search for additional Research courses"
              >
                Research (2nd)
              </button>
            </div>
          ) : (
            <button
              onClick={() => onAddCourse(`search:${requirement.categoryCode}`)}
              className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200 transition-colors"
              title="Search for courses"
            >
              Search Courses
            </button>
          )}
        </div>
      )}
    </div>
  );
}