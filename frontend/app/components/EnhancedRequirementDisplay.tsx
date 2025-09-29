'use client';

import { CheckCircle, Circle, Users, Award, BookOpen, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RequirementOption } from '@/types/program';
import { RequirementItemProgress } from '@/lib/requirementTracking';

interface EnhancedRequirementDisplayProps {
  requirement: RequirementItemProgress;
  onAddCourse?: (courseId: string) => void;
}

export function EnhancedRequirementDisplay({ requirement, onAddCourse }: EnhancedRequirementDisplayProps) {
  // Check if this is an OR group by looking at the courseOptions
  const hasAlternatives = requirement.courseOptions.length > 1 && !requirement.courseOptions.every(opt => opt.isRequired);
  const isLevelRequirement = requirement.name.includes(' level courses') || requirement.name.includes('400+') || requirement.name.includes('300+');

  // Calculate completion status
  const completedCount = requirement.completedCount || requirement.courseOptions.filter(opt => opt.isCompleted).length;
  const requiredCount = requirement.requiredCount || (hasAlternatives ? 1 : requirement.courseOptions.length);
  const progressPercentage = requiredCount > 0 ? (completedCount / requiredCount) * 100 : 0;

  return (
    <div className={cn(
      "border rounded-lg p-4 transition-colors",
      requirement.isCompleted ? "bg-green-50 border-green-200" : "bg-white border-gray-200"
    )}>
      {/* Requirement Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3 flex-1">
          <div className={cn(
            "flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center",
            requirement.isCompleted ? "bg-green-500 text-white" : "border-2 border-gray-300"
          )}>
            {requirement.isCompleted ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <Circle className="w-4 h-4 text-gray-400" />
            )}
          </div>
          <div className="flex-1">
            <h4 className={cn(
              "font-medium",
              requirement.isCompleted ? "text-green-900" : "text-gray-900"
            )}>
              {requirement.name}
            </h4>
            <div className="flex items-center gap-4 mt-1">
              <span className="text-sm text-gray-700">
                {completedCount} of {requiredCount} completed
              </span>
              {progressPercentage > 0 && progressPercentage < 100 && (
                <div className="flex items-center gap-2">
                  <div className="w-20 bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${progressPercentage}%` }}
                    />
                  </div>
                  <span className="text-xs text-gray-700">{Math.round(progressPercentage)}%</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Course Options Display */}
      <div className="ml-9">
        {hasAlternatives ? (
          <OrGroupDisplay
            requirement={requirement}
            onAddCourse={onAddCourse}
          />
        ) : isLevelRequirement ? (
          <LevelRequirementDisplay
            requirement={requirement}
            onAddCourse={onAddCourse}
          />
        ) : (
          <RegularRequirementDisplay
            requirement={requirement}
            onAddCourse={onAddCourse}
          />
        )}
      </div>
    </div>
  );
}

function OrGroupDisplay({ requirement, onAddCourse }: { requirement: RequirementItemProgress; onAddCourse?: (courseId: string) => void }) {
  const completedOptions = requirement.courseOptions.filter(opt => opt.isCompleted);
  const availableOptions = requirement.courseOptions.filter(opt => !opt.isCompleted);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-orange-700 bg-orange-50 px-3 py-2 rounded-lg">
        <Users className="w-4 h-4" />
        <span className="font-medium">Choose any one option:</span>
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

function LevelRequirementDisplay({ requirement, onAddCourse }: { requirement: RequirementItemProgress; onAddCourse?: (courseId: string) => void }) {
  const completedOptions = requirement.courseOptions.filter(opt => opt.isCompleted);
  const availableOptions = requirement.courseOptions.filter(opt => !opt.isCompleted);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-purple-700 bg-purple-50 px-3 py-2 rounded-lg">
        <Target className="w-4 h-4" />
        <span className="font-medium">Level Requirement</span>
      </div>

      {/* Progress for Level Requirements */}
      {requirement.requiredCount && requirement.requiredCount > 1 && (
        <div className="text-sm text-gray-700">
          Need {requirement.requiredCount} courses • {requirement.completedCount || 0} completed
        </div>
      )}

      {/* Completed Options */}
      {completedOptions.length > 0 && (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-green-700">✓ Courses Completed:</h5>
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
        <div>
          <div className="font-medium text-gray-900">{option.courseId}</div>
          {option.courseName && option.courseName !== option.courseId && (
            <div className="text-sm text-gray-700">{option.courseName}</div>
          )}
          {option.credits && (
            <div className="text-xs text-gray-700">{option.credits} credits</div>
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