'use client';

import { CheckCircle, Circle, Users, Award, BookOpen, Target, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RequirementOption } from '@/types/program';
import { RequirementItemProgress } from '@/lib/requirementTracking';
import { useState } from 'react';

interface EnhancedRequirementDisplayProps {
  requirement: RequirementItemProgress;
  onAddCourse?: (courseId: string) => void;
}

export function EnhancedRequirementDisplay({ requirement, onAddCourse }: EnhancedRequirementDisplayProps) {
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  // Check if this is an OR group by looking at the courseOptions
  const hasAlternatives = requirement.courseOptions.length > 1 && !requirement.courseOptions.every(opt => opt.isRequired);
  const isLevelRequirement = requirement.name.includes(' level courses') || requirement.name.includes('400+') || requirement.name.includes('300+');
  const isChooseNRequirement = requirement.name.toLowerCase().includes('choose') && requirement.requiredCount && requirement.requiredCount > 1;

  // Calculate completion status
  const completedCount = requirement.completedCount || requirement.courseOptions.filter(opt => opt.isCompleted).length;
  const requiredCount = requirement.requiredCount || (hasAlternatives ? 1 : requirement.courseOptions.length);
  const progressPercentage = requiredCount > 0 ? (completedCount / requiredCount) * 100 : 0;

  // Get completed course IDs for display
  const completedCourseIds = requirement.courseOptions
    .filter(opt => opt.isCompleted)
    .map(opt => opt.courseId);

  const hasMultipleOptions = (hasAlternatives || isChooseNRequirement) && requirement.courseOptions.length > 3;

  return (
    <>
      <div
        className={cn(
          "border rounded-lg p-3 transition-colors",
          requirement.isCompleted ? "bg-green-50 border-green-200" : "bg-white border-gray-200",
          hasMultipleOptions && "cursor-pointer hover:border-blue-300"
        )}
        onClick={() => hasMultipleOptions && setShowOptionsModal(true)}
      >
        <div className="flex items-center gap-3">
          {/* Checkbox */}
          <div className={cn(
            "flex-shrink-0 w-5 h-5 rounded flex items-center justify-center",
            requirement.isCompleted ? "bg-green-500 text-white" : "border-2 border-gray-300"
          )}>
            {requirement.isCompleted && <CheckCircle className="w-4 h-4" />}
          </div>

          {/* Requirement Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <div className="font-medium text-gray-900">
                {requirement.name}
              </div>

              {/* Show count for group/level requirements */}
              {(hasAlternatives || isChooseNRequirement || isLevelRequirement) &&
               requirement.courseOptions.length > 1 && (
                <span className={cn(
                  "text-xs font-medium px-1.5 py-0.5 rounded",
                  requirement.isCompleted
                    ? "bg-green-200 text-green-800"
                    : completedCount > 0
                    ? "bg-blue-200 text-blue-800"
                    : "bg-gray-200 text-gray-600"
                )}>
                  {completedCount}/{requiredCount}
                </span>
              )}

              {/* Show expand icon for options */}
              {hasMultipleOptions && (
                <ChevronRight className="w-4 h-4 text-gray-400" />
              )}
            </div>

            {/* Show fulfilled by text ONLY for group requirements */}
            {(hasAlternatives || isChooseNRequirement || isLevelRequirement) &&
             completedCourseIds.length > 0 &&
             requirement.courseOptions.length > 1 && (
              <div className="text-sm text-green-700 mt-0.5">
                ✓ {completedCourseIds.join(', ')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Options Modal */}
      {showOptionsModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowOptionsModal(false)}
        >
          <div
            className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b bg-gray-50">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-lg text-gray-900">
                  {requirement.name}
                </h3>
                <button
                  onClick={() => setShowOptionsModal(false)}
                  className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
                >
                  ×
                </button>
              </div>
              <p className="text-sm text-gray-600 mt-1">
                Select {requiredCount} course{requiredCount > 1 ? 's' : ''} from the options below
              </p>
            </div>

            <div className="overflow-y-auto max-h-[calc(80vh-120px)] p-4">
              <div className="space-y-2">
                {requirement.courseOptions.map((option, index) => {
                  // Check if this is a grouped option (AND group)
                  const isGroupedOption = 'alternatives' in option && option.alternatives;

                  return (
                    <div
                      key={index}
                      className={cn(
                        "flex items-center justify-between p-3 rounded-lg border",
                        option.isCompleted
                          ? "bg-green-50 border-green-200"
                          : "bg-gray-50 border-gray-200"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "w-5 h-5 rounded flex items-center justify-center flex-shrink-0",
                          option.isCompleted ? "bg-green-500 text-white" : "border-2 border-gray-300"
                        )}>
                          {option.isCompleted && <CheckCircle className="w-4 h-4" />}
                        </div>
                        <div>
                          {isGroupedOption ? (
                            // For AND groups, show the group name (e.g., "CHEM 101 AND CHEM 101L")
                            <div className="font-medium text-gray-900">{('name' in option) ? (option as any).name : option.courseId}</div>
                          ) : (
                            // For single courses
                            <>
                              <div className="font-medium text-gray-900">{option.courseId}</div>
                              {option.courseName && option.courseName !== option.courseId && (
                                <div className="text-sm text-gray-600">{option.courseName}</div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      {option.isCompleted && (
                        <span className="text-xs bg-green-200 text-green-800 px-2 py-1 rounded font-medium">
                          Selected
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function OrGroupDisplay({ requirement, onAddCourse }: { requirement: RequirementItemProgress; onAddCourse?: (courseId: string) => void }) {
  const completedOptions = requirement.courseOptions.filter(opt => opt.isCompleted);
  const availableOptions = requirement.courseOptions.filter(opt => !opt.isCompleted);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-orange-700 bg-orange-50 px-3 py-2 rounded-lg">
        <Users className="w-4 h-4" />
        <span className="font-medium">
          Choose any one option
          {completedOptions.length > 0 && (
            <span className="ml-1 text-green-700 font-semibold">
              • Fulfilled by: {completedOptions.map(opt => opt.courseId).join(', ')}
            </span>
          )}
        </span>
      </div>

      {/* Completed Options */}
      {completedOptions.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-green-700">✓ Completed:</h5>
          {completedOptions.map((option) => (
            <CourseOptionCard
              key={option.courseId}
              option={option}
              onAddCourse={onAddCourse}
              variant="completed"
            />
          ))}
        </div>
      )}

      {/* Available Options */}
      {availableOptions.length > 0 && !requirement.isCompleted && (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-gray-700">Available Options:</h5>
          {availableOptions.map((option) => (
            <CourseOptionCard
              key={option.courseId}
              option={option}
              onAddCourse={onAddCourse}
              variant="available"
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ChooseNDisplay({ requirement, onAddCourse }: { requirement: RequirementItemProgress; onAddCourse?: (courseId: string) => void }) {
  const completedOptions = requirement.courseOptions.filter(opt => opt.isCompleted);
  const availableOptions = requirement.courseOptions.filter(opt => !opt.isCompleted);
  const requiredCount = requirement.requiredCount || 1;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 px-3 py-2 rounded-lg">
        <Users className="w-4 h-4" />
        <span className="font-medium">
          Choose {requiredCount} from {requirement.courseOptions.length} options
          {completedOptions.length > 0 && (
            <span className="ml-1 text-green-700 font-semibold">
              • Fulfilled by: {completedOptions.map(opt => opt.courseId).join(', ')}
            </span>
          )}
        </span>
      </div>

      {/* Completed Options */}
      {completedOptions.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-green-700">✓ Completed ({completedOptions.length}/{requiredCount}):</h5>
          {completedOptions.map((option) => (
            <CourseOptionCard
              key={option.courseId}
              option={option}
              onAddCourse={onAddCourse}
              variant="completed"
            />
          ))}
        </div>
      )}

      {/* Available Options */}
      {availableOptions.length > 0 && !requirement.isCompleted && (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-gray-700">
            Available Options ({requiredCount - completedOptions.length} more needed):
          </h5>
          {availableOptions.map((option) => (
            <CourseOptionCard
              key={option.courseId}
              option={option}
              onAddCourse={onAddCourse}
              variant="available"
            />
          ))}
        </div>
      )}
    </div>
  );
}

function LevelRequirementDisplay({ requirement, onAddCourse }: { requirement: RequirementItemProgress; onAddCourse?: (courseId: string) => void }) {
  const completedOptions = requirement.courseOptions.filter(opt => opt.isCompleted);
  const availableOptions = requirement.courseOptions.filter(opt => !opt.isCompleted);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-purple-700 bg-purple-50 px-3 py-2 rounded-lg">
        <Target className="w-4 h-4" />
        <span className="font-medium">
          Level Requirement
          {requirement.requiredCount && requirement.requiredCount > 1 && (
            <span className="ml-2 text-gray-700">
              • Need {requirement.requiredCount} courses, {requirement.completedCount || 0} completed
            </span>
          )}
        </span>
      </div>

      {/* Completed Options */}
      {completedOptions.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-green-700">
            ✓ Fulfilled by: {completedOptions.map(opt => opt.courseId).join(', ')}
          </h5>
          {completedOptions.map((option) => (
            <CourseOptionCard
              key={option.courseId}
              option={option}
              onAddCourse={onAddCourse}
              variant="completed"
            />
          ))}
        </div>
      )}

      {/* Show remaining needed if not complete */}
      {!requirement.isCompleted && requirement.requiredCount && (
        <div className="text-sm text-gray-700 bg-gray-50 px-3 py-2 rounded">
          Still need {(requirement.requiredCount - (requirement.completedCount || 0))} more courses
        </div>
      )}
    </div>
  );
}

function RegularRequirementDisplay({ requirement, onAddCourse }: { requirement: RequirementItemProgress; onAddCourse?: (courseId: string) => void }) {
  return (
    <div className="space-y-2">
      {requirement.courseOptions.map((option) => (
        <CourseOptionCard
          key={option.courseId}
          option={option}
          onAddCourse={onAddCourse}
          variant={option.isCompleted ? "completed" : "available"}
        />
      ))}
    </div>
  );
}

function CourseOptionCard({
  option,
  onAddCourse,
  variant
}: {
  option: any;
  onAddCourse?: (courseId: string) => void;
  variant: 'completed' | 'available';
}) {
  const isLevel = option.courseId.includes('+');

  return (
    <div className={cn(
      "flex items-center justify-between p-3 rounded-lg border",
      variant === 'completed'
        ? "bg-green-50 border-green-200"
        : "bg-gray-50 border-gray-200 hover:bg-gray-100"
    )}>
      <div className="flex items-center gap-3">
        <div className={cn(
          "flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center",
          isLevel ? "bg-purple-100" : "bg-blue-100"
        )}>
          {isLevel ? (
            <Target className={cn("w-4 h-4", variant === 'completed' ? "text-purple-600" : "text-purple-500")} />
          ) : (
            <BookOpen className={cn("w-4 h-4", variant === 'completed' ? "text-blue-600" : "text-blue-500")} />
          )}
        </div>
        <div className="flex-1">
          <div className="font-medium text-gray-900">{option.courseId}</div>
          {option.courseName && option.courseName !== option.courseId && (
            <div className="text-sm text-gray-700">{option.courseName}</div>
          )}
          {option.credits && (
            <div className="text-xs text-gray-700">{option.credits} credits</div>
          )}
          {option.sameAsNote && (
            <div className="text-xs text-purple-700 mt-1">
              {option.sameAsNote}
            </div>
          )}
        </div>
      </div>

      {variant === 'completed' && (
        <CheckCircle className="w-5 h-5 text-green-600" />
      )}

      {variant === 'available' && onAddCourse && !isLevel && (
        <button
          onClick={() => onAddCourse(option.courseId)}
          className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
        >
          Add
        </button>
      )}
    </div>
  );
}