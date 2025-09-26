'use client';

import { GraduationCap, Award, CheckCircle, Circle, BarChart, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState } from 'react';
import { Program } from '@/types/program';
import { RequirementProgress as RequirementProgressType } from '@/lib/requirementTracking';
import { RequirementCourseCard } from './RequirementCourseCard';

interface RequirementProgressProps {
  programs: Program[];
  progress: RequirementProgressType[];
  onAddCourse?: (courseId: string) => void;
}

export function RequirementProgress({ programs, progress, onAddCourse }: RequirementProgressProps) {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());

  const toggleSection = (sectionId: string) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(sectionId)) {
      newExpanded.delete(sectionId);
    } else {
      newExpanded.add(sectionId);
    }
    setExpandedSections(newExpanded);
  };
  if (programs.length === 0) {
    return (
      <div className="bg-white p-6 rounded-lg border">
        <div className="text-center py-8">
          <BarChart className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            Track Your Progress
          </h3>
          <p className="text-gray-600">
            Select your major or minor to see requirement progress
          </p>
        </div>
      </div>
    );
  }

  const groupedProgress = progress.reduce((acc, item) => {
    const program = programs.find(p =>
      p.requirements?.some(req => req.id === item.id)
    );

    if (program) {
      if (!acc[program.program_id]) {
        acc[program.program_id] = {
          program,
          requirements: []
        };
      }
      acc[program.program_id].requirements.push(item);
    }

    return acc;
  }, {} as Record<string, { program: Program; requirements: RequirementProgressType[] }>);

  return (
    <div className="space-y-6">
      {Object.values(groupedProgress).map(({ program, requirements }) => {
        const totalRequirements = requirements.reduce((sum, req) => sum + req.totalRequirements, 0);
        const completedRequirements = requirements.reduce((sum, req) => sum + req.completedRequirements, 0);
        const progressPercentage = totalRequirements > 0 ? (completedRequirements / totalRequirements) * 100 : 0;

        const Icon = program.program_type === 'Major' ? GraduationCap : Award;

        return (
          <div key={program.program_id} className="bg-white p-6 rounded-lg border">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <Icon className={`w-6 h-6 ${
                  program.program_type === 'Major' ? 'text-blue-600' : 'text-purple-600'
                }`} />
                <div>
                  <h3 className="font-semibold text-gray-900">{program.name}</h3>
                  <p className="text-sm text-gray-600">{program.program_type}</p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-gray-900">
                  {Math.round(progressPercentage)}%
                </div>
                <div className="text-sm text-gray-600">
                  {completedRequirements} of {totalRequirements} requirements
                </div>
              </div>
            </div>

            <div className="w-full bg-gray-200 rounded-full h-2 mb-6">
              <div
                className={`h-2 rounded-full transition-all duration-300 ${
                  program.program_type === 'Major' ? 'bg-blue-600' : 'bg-purple-600'
                }`}
                style={{ width: `${progressPercentage}%` }}
              />
            </div>

            <div className="space-y-4">
              {requirements.map((section) => {
                const sectionKey = `${program.program_id}-${section.id}`;
                const isExpanded = expandedSections.has(sectionKey);

                return (
                  <div key={section.id} className="border-l-4 border-gray-200 pl-4">
                    <button
                      onClick={() => toggleSection(sectionKey)}
                      className="w-full flex items-center justify-between mb-2 text-left hover:bg-gray-50 p-2 rounded -ml-2"
                    >
                      <div className="flex items-center gap-2">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-gray-400" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-gray-400" />
                        )}
                        <h4 className="font-medium text-gray-900">{section.title}</h4>
                      </div>
                      <span className="text-sm text-gray-600">
                        {section.completedRequirements}/{section.totalRequirements}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="space-y-4 ml-6">
                        {section.requirements.map((requirement) => (
                          <div key={requirement.id} className="space-y-2">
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
                                {requirement.name}
                              </span>
                              {requirement.requiredCount && (
                                <span className="text-xs text-gray-500">
                                  ({requirement.completedCount}/{requirement.requiredCount})
                                </span>
                              )}
                            </div>

                            <div className="grid gap-2 ml-6">
                              {requirement.courseOptions.map((course) => (
                                <RequirementCourseCard
                                  key={course.courseId}
                                  course={course}
                                  programId={program.program_id}
                                  requirementId={requirement.id}
                                  onAddCourse={onAddCourse}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}