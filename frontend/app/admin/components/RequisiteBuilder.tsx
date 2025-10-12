'use client';

import { useState } from 'react';
import type { RequisiteRule, RequisiteNode, CourseReference, RequisiteType, AdminCourse, MinimumGrade } from '../../../types/admin';
import {
  createCourseNode,
  createGroupNode,
  requisiteTreeToText,
  validateRequisiteTree,
  generateNodeId,
} from '../../../lib/utils/requisites';
import { adminCourseApi } from '../../../lib/admin-api';
import { Search, Plus, Trash2, Eye, EyeOff, GripVertical } from 'lucide-react';
import RequisiteSimpleTree from '../../components/RequisiteSimpleTree';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const formatRequisiteType = (type: string): string => {
  switch (type) {
    case 'prerequisite':
      return 'Prerequisite';
    case 'corequisite':
      return 'Corequisite';
    case 'pre_or_corequisite':
      return 'Pre or Corequisite';
    default:
      return type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ');
  }
};

interface RequisiteBuilderProps {
  rules: RequisiteRule[];
  onChange: (rules: RequisiteRule[]) => void;
  error?: string;
}

interface CourseSearchProps {
  onSelect: (course: CourseReference) => void;
  exclude?: string[];
  placeholder?: string;
}

// Real course search using the API
const searchCourses = async (query: string): Promise<CourseReference[]> => {
  try {
    const courses = await adminCourseApi.getAll({
      is_active: true, // Only get active courses
    });

    const searchQuery = query.toLowerCase().trim();

    // Check if query looks like a course code (e.g., "COMP 210", "comp210", "COMP210")
    const courseCodeRegex = /^([a-zA-Z]+)\s*(\d+[a-zA-Z]*)$/;
    const courseCodeMatch = searchQuery.match(courseCodeRegex);

    let exactMatches: AdminCourse[] = [];
    let partialMatches: AdminCourse[] = [];

    if (courseCodeMatch) {
      const [, dept, num] = courseCodeMatch;
      const deptClean = dept.toUpperCase();
      const numClean = num.toUpperCase();

      // Look for exact course code matches first
      exactMatches = courses.filter((course: AdminCourse) =>
        course.department.toUpperCase() === deptClean &&
        course.courseNumber.toUpperCase() === numClean
      );

      // If no exact matches, look for partial matches within the same department
      if (exactMatches.length === 0) {
        partialMatches = courses.filter((course: AdminCourse) =>
          course.department.toLowerCase() === dept.toLowerCase() &&
          course.courseNumber.toLowerCase().includes(num.toLowerCase())
        );
      }
    }

    // If no course code pattern or no exact/partial matches found, do general search
    if (exactMatches.length === 0 && partialMatches.length === 0) {
      partialMatches = courses.filter((course: AdminCourse) =>
        course.department.toLowerCase().includes(searchQuery) ||
        course.courseNumber.toLowerCase().includes(searchQuery) ||
        course.courseName.toLowerCase().includes(searchQuery)
      );
    }

    // Combine results with exact matches first
    const filteredCourses = [...exactMatches, ...partialMatches];

    // Transform API response to CourseReference format
    return filteredCourses.map((course: AdminCourse) => ({
      id: course.id!.toString(),
      department: course.department,
      number: course.courseNumber,
      name: course.courseName,
    }));
  } catch (error) {
    console.error('Error searching courses:', error);
    return [];
  }
};

const CourseSearch: React.FC<CourseSearchProps> = ({ onSelect, exclude = [], placeholder = "Search courses..." }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CourseReference[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);

  // Hardcoded instructor permission option
  const instructorPermission: CourseReference = {
    id: 'INSTRUCTOR_PERMISSION',
    department: 'INSTRUCTOR',
    number: 'PERMISSION',
    name: 'Permission of Instructor'
  };

  const handleSearch = async (searchQuery: string) => {
    setQuery(searchQuery);
    if (searchQuery.trim().length < 2) {
      setResults([]);
      setShowResults(false);
      return;
    }

    setIsSearching(true);
    setShowResults(true);
    try {
      const courses = await searchCourses(searchQuery);
      const filteredCourses = courses.filter(course => !exclude.includes(`${course.department} ${course.number}`));

      // Add instructor permission option if it matches the search and isn't excluded
      const instructorPermissionMatches =
        'permission'.includes(searchQuery.toLowerCase()) ||
        'instructor'.includes(searchQuery.toLowerCase()) ||
        'instr'.includes(searchQuery.toLowerCase());

      const instructorPermissionExcluded = exclude.includes(`${instructorPermission.department} ${instructorPermission.number}`);

      if (instructorPermissionMatches && !instructorPermissionExcluded) {
        setResults([instructorPermission, ...filteredCourses]);
      } else {
        setResults(filteredCourses);
      }
    } catch (error) {
      console.error('Error searching courses:', error);
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelect = (course: CourseReference) => {
    onSelect(course);
    setQuery(`${course.department} ${course.number}`);
    setResults([]);
    setShowResults(false);
  };

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => query.length >= 2 && setShowResults(true)}
          placeholder={placeholder}
          className="block w-full pl-12 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
        />
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
      </div>

      {showResults && (
        <div className="absolute z-20 mt-1 w-full bg-white shadow-lg rounded-md border max-h-48 overflow-y-auto">
          {isSearching ? (
            <div className="p-3 text-sm text-gray-700">Searching...</div>
          ) : results.length > 0 ? (
            results.map((course) => (
              <button
                key={course.id}
                type="button"
                onClick={() => handleSelect(course)}
                className={`w-full text-left p-3 hover:bg-gray-50 border-b last:border-b-0 focus:bg-blue-50 focus:outline-none ${course.id === 'INSTRUCTOR_PERMISSION' ? 'bg-amber-50 hover:bg-amber-100' : ''
                  }`}
              >
                <div className="font-medium text-gray-900">
                  {course.department} {course.number}
                </div>
                <div className="text-sm text-gray-700">{course.name}</div>
              </button>
            ))
          ) : query.length >= 2 ? (
            <div className="p-3 text-sm text-gray-700">No courses found</div>
          ) : (
            <div className="p-3 text-sm text-gray-700">Type at least 2 characters to search</div>
          )}
        </div>
      )}
    </div>
  );
};

interface RequisiteNodeComponentProps {
  node: RequisiteNode;
  depth: number;
  isFirst: boolean;
  onUpdate: (updatedNode: RequisiteNode) => void;
  onRemove: () => void;
  onAddSibling: (type: 'course' | 'group') => void;
  onAddParent: () => void;
  showOperator: boolean;
  parentOperator?: 'AND' | 'OR' | 'CHOOSE_N'; // The parent's operator for display between siblings
  usedCourses: string[];
  isDraggable?: boolean;
}

interface SortableNodeWrapperProps {
  id: string;
  children: React.ReactNode;
  showHandle?: boolean;
}

const SortableNodeWrapper: React.FC<SortableNodeWrapperProps> = ({ id, children, showHandle = true }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="relative group/sortable">
      {showHandle && (
        <div
          {...attributes}
          {...listeners}
          className="absolute left-0 top-3 cursor-grab active:cursor-grabbing p-1.5 hover:bg-gray-200/80 rounded opacity-0 group-hover/sortable:opacity-100 transition-opacity z-10 bg-white/90 shadow-sm border border-gray-200"
          style={{ marginLeft: '-30px' }}
        >
          <GripVertical className="w-3.5 h-3.5 text-gray-500" />
        </div>
      )}
      {children}
    </div>
  );
};

const RequisiteNodeComponent: React.FC<RequisiteNodeComponentProps> = ({
  node,
  depth,
  isFirst,
  onUpdate,
  onRemove,
  onAddSibling,
  onAddParent,
  showOperator,
  parentOperator,
  usedCourses,
  isDraggable = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const updateNode = (updates: Partial<RequisiteNode>) => {
    onUpdate({ ...node, ...updates });
  };

  const addChildNode = (type: 'course' | 'group') => {
    if (node.type !== 'group') return;

    const newNode = type === 'course'
      ? createCourseNode()
      : createGroupNode('AND', []);

    const updatedChildren = [...(node.children || []), newNode];
    updateNode({ children: updatedChildren });
  };

  const updateChild = (index: number, updatedChild: RequisiteNode) => {
    if (node.type !== 'group' || !node.children) return;

    const updatedChildren = [...node.children];
    updatedChildren[index] = updatedChild;
    updateNode({ children: updatedChildren });
  };

  const removeChild = (index: number) => {
    if (node.type !== 'group' || !node.children) return;

    const updatedChildren = node.children.filter((_, i) => i !== index);
    updateNode({ children: updatedChildren });
  };

  const addChildSibling = (childIndex: number, type: 'course' | 'group') => {
    if (node.type !== 'group' || !node.children) return;

    const newNode = type === 'course'
      ? createCourseNode()
      : createGroupNode('AND', []);

    const updatedChildren = [...node.children];
    updatedChildren.splice(childIndex + 1, 0, newNode);
    updateNode({ children: updatedChildren });
  };

  const addParentToChild = (childIndex: number) => {
    if (node.type !== 'group' || !node.children) return;

    // Get the child that will become the child of the new parent
    const existingChild = node.children[childIndex];

    // Create a new parent group with the existing child as its only child
    const newParentGroup = createGroupNode('AND', [existingChild]);

    // Replace the existing child with the new parent group
    const updatedChildren = [...node.children];
    updatedChildren[childIndex] = newParentGroup;
    updateNode({ children: updatedChildren });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id || !node.children) {
      setActiveId(null);
      return;
    }

    const oldIndex = node.children.findIndex((child) => child.id === active.id);
    const newIndex = node.children.findIndex((child) => child.id === over.id);

    if (oldIndex !== -1 && newIndex !== -1) {
      const reorderedChildren = arrayMove(node.children, oldIndex, newIndex);
      updateNode({ children: reorderedChildren });
    }

    setActiveId(null);
  };

  const indentStyle = {
    marginLeft: `${depth * 20}px`
  };

  const borderColors = ['border-blue-200', 'border-green-200', 'border-purple-200', 'border-orange-200'];
  const bgColors = ['bg-blue-50', 'bg-green-50', 'bg-purple-50', 'bg-orange-50'];
  const colorIndex = depth % 4;

  return (
    <div style={indentStyle} className="mb-3">
      <div className={`border rounded-lg p-4 ${borderColors[colorIndex]} ${bgColors[colorIndex]}`}>
        {/* Operator display for non-first siblings */}
        {showOperator && !isFirst && (
          <div className="text-center text-sm font-semibold text-gray-700 mb-3 py-1 px-3 bg-white rounded">
            {parentOperator === 'CHOOSE_N' ? 'OR' : (parentOperator || 'AND')}
          </div>
        )}

        {/* Course Node */}
        {node.type === 'course' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">Course Requirement</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onAddSibling('course')}
                  className="text-xs px-3 py-1 bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200 transition-colors"
                >
                  + Course
                </button>
                <button
                  type="button"
                  onClick={() => onAddSibling('group')}
                  className="text-xs px-3 py-1 bg-green-100 text-green-700 rounded-md hover:bg-green-200 transition-colors"
                >
                  + Group
                </button>
                <button
                  type="button"
                  onClick={onRemove}
                  className="text-xs px-3 py-1 bg-red-100 text-red-700 rounded-md hover:bg-red-200 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            {node.course && (node.course.department || node.course.number) ? (
              <div className="p-3 bg-white rounded-md border space-y-3">
                <div>
                  <div className="font-medium text-gray-900">
                    {node.course.department} {node.course.number}
                  </div>
                  <div className="text-sm text-gray-700">{node.course.name}</div>
                </div>

                {/* Only show minimum grade for actual courses, not instructor permission */}
                {node.course.id !== 'INSTRUCTOR_PERMISSION' && (
                  <div>
                    <label htmlFor={`grade-${node.id}`} className="block text-sm font-medium text-gray-700 mb-1">
                      Minimum Grade Required
                    </label>
                    <select
                      id={`grade-${node.id}`}
                      value={node.course.minimumGrade || ''}
                      onChange={(e) => updateNode({
                        course: {
                          ...node.course!,
                          minimumGrade: e.target.value as MinimumGrade || undefined
                        }
                      })}
                      className="block w-full text-sm border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
                    >
                      <option value="">No minimum grade</option>
                      <option value="A">A</option>
                      <option value="A-">A-</option>
                      <option value="B+">B+</option>
                      <option value="B">B</option>
                      <option value="B-">B-</option>
                      <option value="C+">C+</option>
                      <option value="C">C</option>
                      <option value="C-">C-</option>
                      <option value="D+">D+</option>
                      <option value="D">D</option>
                      <option value="D-">D-</option>
                      <option value="F">F</option>
                    </select>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => updateNode({ course: { id: '', department: '', number: '', name: '' } })}
                  className="text-xs text-blue-600 hover:text-blue-800"
                >
                  Change course
                </button>
              </div>
            ) : (
              <CourseSearch
                onSelect={(course) => updateNode({ course })}
                exclude={usedCourses}
                placeholder="Search for a required course..."
              />
            )}
          </div>
        )}

        {/* Group Node */}
        {node.type === 'group' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-medium text-gray-700">Group</span>
                {node.children && node.children.length > 1 && (
                  <>
                    <select
                      value={node.operator || 'AND'}
                      onChange={(e) => {
                        const newOperator = e.target.value as 'AND' | 'OR' | 'CHOOSE_N';
                        updateNode({
                          operator: newOperator,
                          selectCount: newOperator === 'CHOOSE_N' ? (node.selectCount || 1) : undefined
                        });
                      }}
                      className="text-sm rounded-md border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                    >
                      <option value="AND">ALL of (AND)</option>
                      <option value="OR">ANY of (OR)</option>
                      <option value="CHOOSE_N">PICK N of</option>
                    </select>
                    {node.operator === 'CHOOSE_N' && (
                      <div className="flex items-center gap-2">
                        <label htmlFor={`select-count-${node.id}`} className="text-sm text-gray-700">
                          Pick
                        </label>
                        <input
                          id={`select-count-${node.id}`}
                          type="number"
                          min="1"
                          max={node.children.length}
                          value={node.selectCount || 1}
                          onChange={(e) => updateNode({ selectCount: parseInt(e.target.value) || 1 })}
                          className="w-16 text-sm rounded-md border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                        />
                        <span className="text-sm text-gray-700">
                          of {node.children.length}
                        </span>
                      </div>
                    )}
                  </>
                )}
                {node.children && node.children.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="text-xs px-3 py-1 bg-white text-gray-700 rounded-md hover:bg-gray-50 transition-colors border"
                  >
                    {isExpanded ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => addChildNode('course')}
                  className="text-xs px-3 py-1 bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200 transition-colors"
                >
                  + Course
                </button>
                <button
                  type="button"
                  onClick={() => addChildNode('group')}
                  className="text-xs px-3 py-1 bg-green-100 text-green-700 rounded-md hover:bg-green-200 transition-colors"
                >
                  + Group
                </button>
                <button
                  type="button"
                  onClick={onAddParent}
                  className="text-xs px-3 py-1 bg-purple-100 text-purple-700 rounded-md hover:bg-purple-200 transition-colors"
                >
                  + Parent
                </button>
                <button
                  type="button"
                  onClick={onRemove}
                  className="text-xs px-3 py-1 bg-red-100 text-red-700 rounded-md hover:bg-red-200 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Children */}
            {isExpanded && node.children && node.children.length > 0 && (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={node.children.map(child => child.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2 border-l-2 border-gray-200 pl-4">
                    {node.children.map((child, index) => (
                      <SortableNodeWrapper key={child.id} id={child.id} showHandle={node.children!.length > 1}>
                        <RequisiteNodeComponent
                          node={child}
                          depth={depth + 1}
                          isFirst={index === 0}
                          showOperator={node.children!.length > 1}
                          parentOperator={node.operator || 'AND'}
                          onUpdate={(updatedChild) => updateChild(index, updatedChild)}
                          onRemove={() => removeChild(index)}
                          onAddSibling={(type) => addChildSibling(index, type)}
                          onAddParent={() => addParentToChild(index)}
                          usedCourses={usedCourses}
                          isDraggable={node.children!.length > 1}
                        />
                      </SortableNodeWrapper>
                    ))}
                  </div>
                </SortableContext>
                <DragOverlay>
                  {activeId ? (
                    <div className="opacity-90 shadow-lg">
                      <RequisiteNodeComponent
                        node={node.children.find(child => child.id === activeId)!}
                        depth={depth + 1}
                        isFirst={false}
                        showOperator={false}
                        onUpdate={() => {}}
                        onRemove={() => {}}
                        onAddSibling={() => {}}
                        onAddParent={() => {}}
                        usedCourses={usedCourses}
                        isDraggable={false}
                      />
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
            )}

            {/* Empty group placeholder */}
            {(!node.children || node.children.length === 0) && (
              <div className="text-center py-6 text-gray-700 italic border-2 border-dashed border-gray-300 rounded-lg bg-white">
                Empty group - add courses or subgroups using the buttons above
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const RequisiteBuilder: React.FC<RequisiteBuilderProps> = ({ rules, onChange, error }) => {
  const [showTextView, setShowTextView] = useState<Record<string, boolean>>({});

  const addRule = (type: RequisiteType) => {
    const newRule: RequisiteRule = {
      id: generateNodeId(),
      requisiteType: type,
      expression: createGroupNode('AND', [])
    };
    onChange([...rules, newRule]);
  };

  const updateRule = (index: number, updatedRule: RequisiteRule) => {
    const updatedRules = [...rules];
    updatedRules[index] = updatedRule;
    onChange(updatedRules);
  };

  const removeRule = (index: number) => {
    const updatedRules = rules.filter((_, i) => i !== index);
    onChange(updatedRules);
  };

  // Get all courses used across all rules to prevent duplicates
  // Note: INSTRUCTOR PERMISSION is excluded from duplicate checking to allow it in multiple rules
  const getAllUsedCourses = (): string[] => {
    const usedCourses: string[] = [];
    rules.forEach(rule => {
      const extractCourses = (node: RequisiteNode): void => {
        if (node.type === 'course' && node.course && node.course.department && node.course.number) {
          const courseKey = `${node.course.department} ${node.course.number}`;
          // Allow INSTRUCTOR PERMISSION to be used in multiple rules
          if (courseKey !== 'INSTRUCTOR PERMISSION') {
            usedCourses.push(courseKey);
          }
        }
        if (node.type === 'group' && node.children) {
          node.children.forEach(child => extractCourses(child));
        }
      };
      extractCourses(rule.expression);
    });
    return usedCourses;
  };

  const usedCourses = getAllUsedCourses();

  // Check if each rule type already exists
  const hasPrerequisite = rules.some(r => r.requisiteType === 'prerequisite');
  const hasCorequisite = rules.some(r => r.requisiteType === 'corequisite');
  const hasPreOrCorequisite = rules.some(r => r.requisiteType === 'pre_or_corequisite');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium text-gray-900">Course Requisites</h3>
          <p className="text-sm text-gray-700 mt-1">
            Define what courses students must take before enrolling in this course
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => addRule('prerequisite')}
            disabled={hasPrerequisite}
            className={`px-4 py-2 text-sm rounded-md transition-colors ${hasPrerequisite
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
              : 'bg-blue-100 text-blue-700 hover:bg-blue-200'
              }`}
            title={hasPrerequisite ? 'Prerequisite rule already exists' : 'Add prerequisite rule'}
          >
            + Prerequisites
          </button>
          <button
            type="button"
            onClick={() => addRule('corequisite')}
            disabled={hasCorequisite}
            className={`px-4 py-2 text-sm rounded-md transition-colors ${hasCorequisite
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
              : 'bg-green-100 text-green-700 hover:bg-green-200'
              }`}
            title={hasCorequisite ? 'Corequisite rule already exists' : 'Add corequisite rule'}
          >
            + Corequisites
          </button>
          <button
            type="button"
            onClick={() => addRule('pre_or_corequisite')}
            disabled={hasPreOrCorequisite}
            className={`px-4 py-2 text-sm rounded-md transition-colors ${hasPreOrCorequisite
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
              : 'bg-purple-100 text-purple-700 hover:bg-purple-200'
              }`}
            title={hasPreOrCorequisite ? 'Pre/Corequisite rule already exists' : 'Add pre/corequisite rule'}
          >
            + Pre/Co
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </div>
      )}

      {rules.length === 0 && (
        <div className="text-center py-12 text-gray-700 border-2 border-dashed border-gray-300 rounded-lg bg-gray-50">
          <div className="space-y-2">
            <p className="text-lg font-medium">No prerequisites defined</p>
            <p className="text-sm">Click one of the buttons above to add prerequisite or corequisite rules</p>
          </div>
        </div>
      )}

      {rules.map((rule, index) => (
        <div key={rule.id} className="border border-gray-300 rounded-lg p-6 bg-white shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <h4 className="text-lg font-medium text-gray-900">
                {formatRequisiteType(rule.requisiteType)}
              </h4>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => removeRule(index)}
                className="text-sm px-3 py-1 text-red-600 hover:text-red-800 border border-red-300 rounded-md hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <RequisiteNodeComponent
            node={rule.expression}
            depth={0}
            isFirst={true}
            showOperator={false}
            parentOperator={undefined} // Root level has no parent
            onUpdate={(updatedExpression) => updateRule(index, { ...rule, expression: updatedExpression })}
            onRemove={() => { }}
            onAddSibling={() => { }}
            onAddParent={() => {
              // For root level, create a new parent and make current node its child
              const newParentGroup = createGroupNode('AND', [rule.expression]);
              updateRule(index, { ...rule, expression: newParentGroup });
            }}
            usedCourses={usedCourses}
          />

          {/* Live Preview */}
          <div className="mt-6 p-4 bg-gray-50 rounded-md border">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-gray-700" />
                <span className="text-sm font-medium text-gray-700">Preview:</span>
              </div>
              <button
                type="button"
                onClick={() => setShowTextView(prev => ({
                  ...prev,
                  [rule.id]: !prev[rule.id]
                }))}
                className="text-xs text-gray-700 hover:text-gray-700 font-medium"
              >
                {showTextView[rule.id] ? 'Show tree' : 'Show text'}
              </button>
            </div>
            <div className="bg-white p-3 rounded border min-h-[3rem]">
              {showTextView[rule.id] ? (
                <div className="text-sm text-gray-900 font-mono">
                  {requisiteTreeToText(rule.expression) || 'No requirements defined'}
                </div>
              ) : (
                <RequisiteSimpleTree
                  node={rule.expression}
                  compact={true}
                />
              )}
            </div>
          </div>
        </div>
      ))}

      {rules.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="text-sm font-medium text-blue-900 mb-2">Summary</h4>
          <div className="space-y-1 text-sm text-blue-800">
            <p>Total requisite rules: {rules.length}</p>
            <p>Courses referenced: {usedCourses.length}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default RequisiteBuilder;