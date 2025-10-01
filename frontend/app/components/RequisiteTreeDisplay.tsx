'use client';

import React from 'react';
import type { RequisiteNode, CourseReference } from '../../types/admin';
import { ChevronRight, ChevronDown, BookOpen, Link as LinkIcon } from 'lucide-react';

interface RequisiteTreeDisplayProps {
  node: RequisiteNode;
  className?: string;
  showExpandToggle?: boolean;
  level?: number;
}

interface RequisiteNodeProps {
  node: RequisiteNode;
  level: number;
  isLast: boolean;
  parentOperator?: 'AND' | 'OR' | 'CHOOSE_N';
}

const CourseDisplay: React.FC<{ course: CourseReference }> = ({ course }) => {
  const courseId = `${course.department} ${course.number}`;

  return (
    <div className="flex items-center space-x-2">
      <div className="flex items-center space-x-1 px-2 py-1 bg-blue-50 border border-blue-200 rounded-md">
        <BookOpen className="w-3 h-3 text-blue-600" />
        <span className="text-sm font-medium text-blue-900">
          {courseId}
        </span>
      </div>
      {course.minimumGrade && (
        <span className="text-xs text-gray-700 bg-gray-100 px-2 py-1 rounded">
          {course.minimumGrade} or better
        </span>
      )}
      {course.name && (
        <span className="text-xs text-gray-700 italic truncate max-w-xs">
          {course.name}
        </span>
      )}
    </div>
  );
};

const OperatorBadge: React.FC<{ operator: 'AND' | 'OR' | 'CHOOSE_N'; variant?: 'primary' | 'secondary'; selectCount?: number }> = ({
  operator,
  variant = 'primary',
  selectCount
}) => {
  const baseClasses = "px-2 py-1 rounded-full text-xs font-semibold uppercase tracking-wide";
  const variantClasses = variant === 'primary'
    ? (operator === 'AND'
      ? "bg-green-100 text-green-800 border border-green-200"
      : operator === 'OR'
      ? "bg-orange-100 text-orange-800 border border-orange-200"
      : "bg-purple-100 text-purple-800 border border-purple-200")
    : (operator === 'AND'
      ? "bg-green-50 text-green-700 border border-green-100"
      : operator === 'OR'
      ? "bg-orange-50 text-orange-700 border border-orange-100"
      : "bg-purple-50 text-purple-700 border border-purple-100");

  const displayText = operator === 'CHOOSE_N' && selectCount
    ? `PICK ${selectCount}`
    : operator;

  return (
    <span className={`${baseClasses} ${variantClasses}`}>
      {displayText}
    </span>
  );
};

const TreeConnector: React.FC<{ isLast: boolean; level: number }> = ({ isLast, level }) => {
  if (level === 0) return null;

  return (
    <div className="flex items-center h-6 w-6 mr-2">
      <div className={`w-3 h-3 border-l-2 border-gray-300 ${!isLast ? 'border-b-2' : ''}`} />
    </div>
  );
};

const RequisiteNodeComponent: React.FC<RequisiteNodeProps> = ({
  node,
  level,
  isLast,
  parentOperator
}) => {
  const [isExpanded, setIsExpanded] = React.useState(level < 2); // Auto-expand first 2 levels

  if (node.type === 'course') {
    if (!node.course || !node.course.department || !node.course.number) {
      return (
        <div className="flex items-center space-x-2 text-gray-700 italic">
          <TreeConnector isLast={isLast} level={level} />
          <span className="text-sm">[Course not selected]</span>
        </div>
      );
    }

    return (
      <div className="flex items-center space-x-2">
        <TreeConnector isLast={isLast} level={level} />
        <CourseDisplay course={node.course} />
      </div>
    );
  }

  if (node.type === 'group') {
    if (!node.children || node.children.length === 0) {
      return (
        <div className="flex items-center space-x-2 text-gray-700 italic">
          <TreeConnector isLast={isLast} level={level} />
          <span className="text-sm">[Empty group]</span>
        </div>
      );
    }

    // If there's only one child, render it directly without group wrapper
    if (node.children.length === 1) {
      return (
        <RequisiteNodeComponent
          node={node.children[0]}
          level={level}
          isLast={isLast}
          parentOperator={node.operator}
        />
      );
    }

    const operator = node.operator || 'AND';
    const selectCount = node.selectCount;
    const hasMultipleLevels = node.children.some(child =>
      child.type === 'group' && child.children && child.children.length > 0
    );

    return (
      <div className="space-y-1">
        <div className="flex items-center space-x-2">
          <TreeConnector isLast={isLast} level={level} />

          {/* Expand/Collapse toggle for complex groups */}
          {hasMultipleLevels && (
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex items-center space-x-1 p-1 hover:bg-gray-100 rounded"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3 text-gray-700" />
              ) : (
                <ChevronRight className="w-3 h-3 text-gray-700" />
              )}
            </button>
          )}

          <OperatorBadge operator={operator} variant={level === 0 ? 'primary' : 'secondary'} selectCount={selectCount} />

          <span className="text-sm text-gray-700">
            {operator === 'CHOOSE_N'
              ? `(Pick ${selectCount} from ${node.children.length} option${node.children.length !== 1 ? 's' : ''})`
              : `(${node.children.length} ${operator === 'AND' ? 'requirement' : 'option'}${node.children.length !== 1 ? 's' : ''})`
            }
          </span>
        </div>

        {/* Render children */}
        {(isExpanded || !hasMultipleLevels) && (
          <div className="ml-4 space-y-1">
            {node.children.map((child, index) => (
              <div key={child.id} className="relative">
                <RequisiteNodeComponent
                  node={child}
                  level={level + 1}
                  isLast={index === node.children.length - 1}
                  parentOperator={operator}
                />

                {/* Operator connector between children (except last) */}
                {index < node.children.length - 1 && (
                  <div className="flex items-center my-1 ml-6">
                    <div className="flex items-center space-x-2 text-xs text-gray-700">
                      <LinkIcon className="w-3 h-3" />
                      <OperatorBadge operator={operator} variant="secondary" selectCount={selectCount} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Show collapsed summary if not expanded */}
        {!isExpanded && hasMultipleLevels && (
          <div className="ml-8 text-xs text-gray-700 italic">
            Click to expand {node.children.length} nested requirements...
          </div>
        )}
      </div>
    );
  }

  return null;
};

export const RequisiteTreeDisplay: React.FC<RequisiteTreeDisplayProps> = ({
  node,
  className = '',
  level = 0
}) => {
  return (
    <div className={`requisite-tree-display space-y-2 ${className}`}>
      <RequisiteNodeComponent
        node={node}
        level={level}
        isLast={true}
        parentOperator={undefined}
      />
    </div>
  );
};

export default RequisiteTreeDisplay;