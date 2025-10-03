'use client';

import React from 'react';
import type { RequisiteNode, CourseReference } from '../../types/admin';

interface RequisiteSimpleTreeProps {
  node: RequisiteNode;
  className?: string;
  compact?: boolean;
}

interface SimpleNodeProps {
  node: RequisiteNode;
  level: number;
  isInline?: boolean;
  compact?: boolean;
}

const SimpleCourseDisplay: React.FC<{ course: CourseReference; compact?: boolean }> = ({
  course,
  compact = false
}) => {
  const courseId = `${course.department} ${course.number}`;

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-800 rounded text-xs font-medium ${compact ? 'text-xs' : 'text-sm'}`}>
      <span>{courseId}</span>
      {course.minimumGrade && (
        <span className="text-blue-600">(≥{course.minimumGrade})</span>
      )}
    </span>
  );
};

const SimpleOperatorBadge: React.FC<{ operator: 'AND' | 'OR' | 'CHOOSE_N'; compact?: boolean; selectCount?: number }> = ({
  operator,
  compact = false,
  selectCount
}) => {
  const badgeClass = operator === 'AND'
    ? "bg-green-100 text-green-700 border-green-200"
    : operator === 'OR'
    ? "bg-orange-100 text-orange-700 border-orange-200"
    : "bg-purple-100 text-purple-700 border-purple-200";

  const displayText = operator === 'CHOOSE_N' && selectCount
    ? `PICK ${selectCount}`
    : operator;

  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border font-semibold uppercase tracking-wide ${compact ? 'text-xs' : 'text-xs'} ${badgeClass}`}>
      {displayText}
    </span>
  );
};

const SimpleNodeComponent: React.FC<SimpleNodeProps> = ({
  node,
  level,
  isInline = false,
  compact = false
}) => {
  if (node.type === 'course') {
    if (!node.course || !node.course.department || !node.course.number) {
      return (
        <span className="text-gray-700 italic text-xs">
          [Course not selected]
        </span>
      );
    }

    return <SimpleCourseDisplay course={node.course} compact={compact} />;
  }

  if (node.type === 'group') {
    if (!node.children || node.children.length === 0) {
      return (
        <span className="text-gray-700 italic text-xs">
          [Empty group]
        </span>
      );
    }

    // If there's only one child, render it directly without group wrapper
    if (node.children.length === 1) {
      return (
        <SimpleNodeComponent
          node={node.children[0]}
          level={level}
          isInline={isInline}
          compact={compact}
        />
      );
    }

    const operator = node.operator || 'AND';
    const selectCount = node.selectCount;

    // Tree-like block display
    return (
      <div className={`space-y-1.5 ${compact ? 'text-xs' : 'text-sm'}`}>
        <div className="flex items-center gap-2">
          <SimpleOperatorBadge operator={operator} compact={compact} selectCount={selectCount} />
          <span className="text-gray-700 text-xs">
            {operator === 'CHOOSE_N'
              ? `Pick ${selectCount} from ${node.children.length}`
              : `${node.children.length} ${operator === 'AND' ? 'requirement' : 'option'}${node.children.length !== 1 ? 's' : ''}`
            }
          </span>
        </div>

        <div className="ml-4 space-y-1">
          {node.children.map((child) => (
            <div key={child.id} className="flex items-start gap-2">
              <span className="text-gray-400 text-xs mt-1">•</span>
              <SimpleNodeComponent
                node={child}
                level={level + 1}
                isInline={false}
                compact={compact}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
};

export const RequisiteSimpleTree: React.FC<RequisiteSimpleTreeProps> = ({
  node,
  className = '',
  compact = false
}) => {
  return (
    <div className={`requisite-simple-tree ${className}`}>
      <SimpleNodeComponent
        node={node}
        level={0}
        isInline={false}
        compact={compact}
      />
    </div>
  );
};

export default RequisiteSimpleTree;