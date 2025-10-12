'use client';

import React from 'react';
import type { ProgramRequirementSection, ProgramRequirement } from '../../types/admin';
import { ChevronRight, BookOpen, Hash, GraduationCap } from 'lucide-react';

interface ProgramRequirementDisplayProps {
  sections: ProgramRequirementSection[];
  className?: string;
}

interface RequirementNodeDisplayProps {
  node: any; // The expression node structure
  level?: number;
}

const CourseNodeDisplay: React.FC<{ course: any }> = ({ course }) => {
  const courseId = `${course.department} ${course.number}`;

  return (
    <div className="flex items-center space-x-2 py-1">
      <div className="flex items-center space-x-1 px-2 py-1 bg-blue-50 border border-blue-200 rounded-md">
        <BookOpen className="w-3 h-3 text-blue-600" />
        <span className="text-sm font-medium text-blue-900">
          {courseId}
        </span>
      </div>
      {course.name && (
        <span className="text-xs text-gray-700 truncate max-w-xs">
          {course.name}
        </span>
      )}
    </div>
  );
};

const LevelNodeDisplay: React.FC<{ node: any }> = ({ node }) => {
  return (
    <div className="flex items-center space-x-2 py-1">
      <div className="flex items-center space-x-1 px-2 py-1 bg-purple-50 border border-purple-200 rounded-md">
        <GraduationCap className="w-3 h-3 text-purple-600" />
        <span className="text-sm font-medium text-purple-900">
          {node.courseCount} {node.department} {node.minLevel}+ level courses
        </span>
      </div>
      {node.minCredits && (
        <span className="text-xs text-gray-700 bg-gray-100 px-2 py-1 rounded">
          {node.minCredits} credits minimum
        </span>
      )}
    </div>
  );
};

interface OperatorBadgeProps {
  operator: 'AND' | 'OR' | 'CHOOSE_N';
  selectCount?: number;
}

const OperatorBadge: React.FC<OperatorBadgeProps> = ({ operator, selectCount }) => {
  let label = '';
  let colorClasses = '';

  switch (operator) {
    case 'AND':
      label = 'ALL required';
      colorClasses = 'bg-green-100 text-green-800 border border-green-200';
      break;

    case 'OR':
      label = 'Choose ONE';
      colorClasses = 'bg-orange-100 text-orange-800 border border-orange-200';
      break;

    case 'CHOOSE_N':
      label = `Choose ${selectCount ?? 'N'}`;
      colorClasses = 'bg-blue-100 text-blue-800 border border-blue-200';
      break;
  }

  return (
    <div
      className={`inline-flex items-center px-2 py-1 text-xs font-medium rounded-full ${colorClasses}`}
    >
      {label}
    </div>
  );
};


const RequirementNodeDisplay: React.FC<RequirementNodeDisplayProps> = ({ node, level = 0 }) => {
  if (!node) return null;

  const indent = level * 16;

  if (node.type === 'course' && node.course) {
    return (
      <div style={{ marginLeft: `${indent}px` }}>
        <CourseNodeDisplay course={node.course} />
      </div>
    );
  }

  if (node.type === 'level') {
    return (
      <div style={{ marginLeft: `${indent}px` }}>
        <LevelNodeDisplay node={node} />
      </div>
    );
  }

  if (node.type === 'group' && node.children) {
    return (
      <div style={{ marginLeft: `${indent}px` }}>
        {node.operator && level > 0 && (
          <div className="mb-2">
            <OperatorBadge
              operator={node.operator}
              selectCount={node.operator === 'CHOOSE_N' ? node.selectCount : undefined}
            />
          </div>
        )}
        <div className={`space-y-1 ${level > 0 ? 'border-l-2 border-gray-200 pl-4' : ''}`}>
          {node.children.map((child: any, index: number) => (
            <RequirementNodeDisplay key={child.id || index} node={child} level={level + 1} />
          ))}
        </div>
      </div>
    );
  }


  return null;
};

const ProgramRequirementDisplay: React.FC<ProgramRequirementDisplayProps> = ({
  sections,
  className = ''
}) => {
  if (!sections || sections.length === 0) {
    return (
      <div className="text-gray-700 text-center py-8">
        No program requirements defined
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${className}`}>
      {sections.map((section) => (
        <div key={section.id} className="border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-lg font-medium text-gray-900">{section.title}</h4>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
              {section.sectionType}
            </span>
          </div>

          {section.requirements && section.requirements.length > 0 && (
            <div className="space-y-4">
              {section.requirements.map((requirement) => (
                <div key={requirement.id} className="bg-gray-50 rounded-md p-4">
                  <div className="font-medium text-gray-900 mb-3 text-sm border-b border-gray-200 pb-2">
                    {requirement.name}
                  </div>
                  {requirement.expression && (
                    <RequirementNodeDisplay node={requirement.expression} />
                  )}
                </div>
              ))}
            </div>
          )}

          {(!section.requirements || section.requirements.length === 0) && (
            <div className="text-gray-700 text-sm italic">
              No specific requirements defined for this section
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export default ProgramRequirementDisplay;