'use client';

import { useState } from 'react';
import type {
  ProgramRequirement,
  ProgramRequirementNode,
  ProgramRequirementOperator,
  CourseReference,
  AdminCourse
} from '../../../types/admin';
import {
  createCourseNode,
  createGroupNode,
  createLevelNode,
  programRequirementToText,
  cloneProgramRequirementTree,
  updateNodeInTree,
  removeNodeFromTree,
  addNodeToGroup,
  calculateEstimatedCredits,
} from '../../../lib/utils/program-requirements';
import { adminCourseApi } from '../../../lib/admin-api';
import { ALL_DEPARTMENTS } from '../../../lib/constants/admin';
import { Search, Trash2, Copy, Eye, EyeOff, ChevronRight, ChevronDown, Settings, BookOpen, Users, Target } from 'lucide-react';

interface ProgramRequirementBuilderProps {
  requirements: ProgramRequirement[];
  onChange: (requirements: ProgramRequirement[]) => void;
  sectionTitle: string;
  error?: string;
}

interface ProgramRequirementNodeComponentProps {
  node: ProgramRequirementNode;
  depth: number;
  isLast: boolean;
  onUpdate: (nodeId: string, updates: Partial<ProgramRequirementNode>) => void;
  onRemove: (nodeId: string) => void;
  onAddChild: (parentId: string, newNode: ProgramRequirementNode) => void;
  onDuplicate: (nodeId: string) => void;
  showOperator: boolean;
  parentOperator?: ProgramRequirementOperator;
}


// Course search using the API
const searchCourses = async (query: string): Promise<CourseReference[]> => {
  try {
    const courses = await adminCourseApi.getAll({
      is_active: true,
    });

    const filteredCourses = courses.filter((course: AdminCourse) =>
      course.department.toLowerCase().includes(query.toLowerCase()) ||
      course.courseNumber.toLowerCase().includes(query.toLowerCase()) ||
      course.courseName.toLowerCase().includes(query.toLowerCase())
    );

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

const CourseSearch: React.FC<{
  onSelect: (course: CourseReference) => void;
  placeholder?: string;
  exclude?: string[];
}> = ({ onSelect, placeholder = "Search courses...", exclude = [] }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CourseReference[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);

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
      setResults(courses.filter(course => !exclude.includes(`${course.department} ${course.number}`)));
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
        <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-y-auto">
          {isSearching ? (
            <div className="flex items-center justify-center py-4">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
              <span className="ml-2 text-sm text-gray-600">Searching...</span>
            </div>
          ) : results.length > 0 ? (
            <div className="py-1">
              {results.map((course) => (
                <button
                  key={`${course.department}-${course.number}`}
                  type="button"
                  onClick={() => handleSelect(course)}
                  className="w-full text-left px-4 py-3 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none border-b border-gray-100 last:border-b-0"
                >
                  <div className="font-medium text-sm text-gray-900">
                    {course.department} {course.number}
                  </div>
                  <div className="text-sm text-gray-600 truncate">{course.name}</div>
                </button>
              ))}
            </div>
          ) : query.length >= 2 ? (
            <div className="px-4 py-3 text-sm text-gray-500">No courses found</div>
          ) : null}
        </div>
      )}
    </div>
  );
};

const ProgramRequirementNodeComponent: React.FC<ProgramRequirementNodeComponentProps> = ({
  node,
  depth,
  isLast,
  onUpdate,
  onRemove,
  onAddChild,
  onDuplicate,
  showOperator,
  parentOperator
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const nodeText = programRequirementToText(node);
  const hasChildren = node.children && node.children.length > 0;

  const handleUpdateNode = (updates: Partial<ProgramRequirementNode>) => {
    onUpdate(node.id, updates);
  };

  const handleAddChild = (type: 'course' | 'group' | 'level') => {
    let newNode: ProgramRequirementNode;

    switch (type) {
      case 'course':
        newNode = createCourseNode();
        break;
      case 'group':
        newNode = createGroupNode();
        break;
      case 'level':
        newNode = createLevelNode();
        break;
    }

    onAddChild(node.id, newNode);
  };

  const renderNodeContent = () => {
    switch (node.type) {
      case 'course':
        return (
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Course
              </label>
              {node.course && node.course.department && node.course.number ? (
                <div className="flex items-center space-x-2">
                  <span className="px-3 py-2 bg-blue-50 text-blue-900 rounded-md text-sm font-medium">
                    {node.course.department} {node.course.number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUpdateNode({ course: { id: '', department: '', number: '', name: '' } })}
                    className="text-red-600 hover:text-red-800 text-sm"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <CourseSearch
                  onSelect={(course) => handleUpdateNode({ course })}
                  placeholder="Search and select a course..."
                />
              )}
            </div>

          </div>
        );

      case 'level':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Number of Courses
                </label>
                <input
                  type="number"
                  min="1"
                  value={node.courseCount || 1}
                  onChange={(e) => handleUpdateNode({ courseCount: parseInt(e.target.value) || 1 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Minimum Credits per Course
                </label>
                <input
                  type="number"
                  min="1"
                  value={node.minCredits || 3}
                  onChange={(e) => handleUpdateNode({ minCredits: parseInt(e.target.value) || 3 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Minimum Level
                </label>
                <input
                  type="number"
                  min="100"
                  max="900"
                  step="100"
                  value={node.minLevel || 100}
                  onChange={(e) => handleUpdateNode({ minLevel: parseInt(e.target.value) || 100 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Maximum Level (optional)
                </label>
                <input
                  type="number"
                  min="100"
                  max="900"
                  step="100"
                  value={node.maxLevel || ''}
                  onChange={(e) => handleUpdateNode({ maxLevel: parseInt(e.target.value) || undefined })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Department (optional)
              </label>
              <select
                value={node.department || ''}
                onChange={(e) => handleUpdateNode({ department: e.target.value || undefined })}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">Any Department</option>
                {ALL_DEPARTMENTS.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Exclude Courses (optional)
              </label>
              <input
                type="text"
                value={node.excludeCourses?.join(', ') || ''}
                onChange={(e) => handleUpdateNode({
                  excludeCourses: e.target.value ? e.target.value.split(',').map(s => s.trim()) : []
                })}
                placeholder="e.g., COMP 496, COMP 690, COMP 692H"
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              />
              <p className="mt-1 text-xs text-gray-500">
                Comma-separated list of courses to exclude
              </p>
            </div>
          </div>
        );

      case 'group':
        return (
          <div className="space-y-4">
            <div className="flex items-center space-x-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Group Type
                </label>
                <select
                  value={node.operator || 'AND'}
                  onChange={(e) => {
                    const newOperator = e.target.value as ProgramRequirementOperator;
                    const updates: Partial<ProgramRequirementNode> = { operator: newOperator };

                    // Set default selectCount for CHOOSE_N
                    if (newOperator === 'CHOOSE_N') {
                      updates.selectCount = node.selectCount || 1;
                    } else {
                      updates.selectCount = undefined;
                    }

                    handleUpdateNode(updates);
                  }}
                  className="block w-32 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                >
                  <option value="AND">ALL of (AND)</option>
                  <option value="OR">ANY of (OR)</option>
                  <option value="CHOOSE_N">CHOOSE N of</option>
                </select>
              </div>

              {node.operator === 'CHOOSE_N' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Number to Choose
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={node.children?.length || 1}
                    value={node.selectCount || 1}
                    onChange={(e) => handleUpdateNode({ selectCount: parseInt(e.target.value) || 1 })}
                    className="block w-20 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                  />
                </div>
              )}
            </div>

            <div className="flex space-x-2">
              <button
                type="button"
                onClick={() => handleAddChild('course')}
                className="px-3 py-1.5 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
              >
                + Course
              </button>
              <button
                type="button"
                onClick={() => handleAddChild('group')}
                className="px-3 py-1.5 text-xs bg-green-100 text-green-700 rounded hover:bg-green-200"
              >
                + Group
              </button>
              <button
                type="button"
                onClick={() => handleAddChild('level')}
                className="px-3 py-1.5 text-xs bg-purple-100 text-purple-700 rounded hover:bg-purple-200"
              >
                + Level Req
              </button>
            </div>
          </div>
        );

      default:
        return <div className="text-gray-500 text-sm">Unknown node type</div>;
    }
  };

  return (
    <div className="relative">
      {/* Connection lines */}
      {depth > 0 && (
        <>
          <div
            className="absolute left-0 top-0 w-6 border-l border-gray-300"
            style={{ height: isLast ? '24px' : '100%' }}
          />
          <div className="absolute left-0 top-6 w-6 border-t border-gray-300" />
        </>
      )}

      <div className={`${depth > 0 ? 'ml-8' : ''} mb-4`}>
        <div className="border border-gray-200 rounded-lg bg-white shadow-sm">
          <div className="p-4">
            {/* Node header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center space-x-2">
                {hasChildren && (
                  <button
                    type="button"
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                )}

                <span className="text-sm font-medium text-gray-900 capitalize">
                  {node.type === 'level' ? 'Level Requirement' : node.type}
                </span>

                {showOperator && parentOperator && (
                  <span className="px-2 py-0.5 text-xs bg-gray-100 text-gray-600 rounded">
                    {parentOperator === 'CHOOSE_N' ? 'Choice' : parentOperator}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setShowPreview(!showPreview)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  {showPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex items-center space-x-1">
                <button
                  type="button"
                  onClick={() => onDuplicate(node.id)}
                  className="p-1 text-gray-400 hover:text-gray-600"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(node.id)}
                  className="p-1 text-red-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Preview text */}
            {showPreview && (
              <div className="mb-3 p-3 bg-gray-50 rounded text-sm text-gray-700 border-l-4 border-blue-400">
                <strong>Preview:</strong> {nodeText || 'Incomplete requirement'}
              </div>
            )}

            {/* Node content */}
            {!isCollapsed && renderNodeContent()}
          </div>
        </div>

        {/* Children */}
        {hasChildren && !isCollapsed && (
          <div className="mt-4">
            {node.children!.map((child, index) => (
              <ProgramRequirementNodeComponent
                key={child.id}
                node={child}
                depth={depth + 1}
                isLast={index === node.children!.length - 1}
                onUpdate={onUpdate}
                onRemove={onRemove}
                onAddChild={onAddChild}
                onDuplicate={onDuplicate}
                showOperator={node.children!.length > 1}
                parentOperator={node.operator}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// Tree preview component for showing requirements structure
const RequirementTreePreview: React.FC<{ node: ProgramRequirementNode; depth?: number }> = ({ node, depth = 0 }) => {
  const indent = depth * 16;

  if (node.type === 'course') {
    if (!node.course || !node.course.department || !node.course.number) {
      return (
        <div className="flex items-center text-gray-500 text-sm" style={{ marginLeft: `${indent}px` }}>
          <BookOpen className="w-3 h-3 mr-2" />
          <span className="italic">Course not selected</span>
        </div>
      );
    }
    return (
      <div className="flex items-center text-sm" style={{ marginLeft: `${indent}px` }}>
        <BookOpen className="w-3 h-3 mr-2 text-blue-600" />
        <span className="font-medium">{node.course.department} {node.course.number}</span>
        <span className="text-gray-600 ml-2">- {node.course.name}</span>
      </div>
    );
  }

  if (node.type === 'level') {
    return (
      <div className="flex items-center text-sm" style={{ marginLeft: `${indent}px` }}>
        <Target className="w-3 h-3 mr-2 text-purple-600" />
        <span className="font-medium">
          {node.courseCount || 1} {node.department || 'Any'} course{(node.courseCount || 1) > 1 ? 's' : ''}
          {node.minLevel && ` (≥${node.minLevel})`}
          {node.minCredits && node.minCredits > 1 && ` (≥${node.minCredits} credits each)`}
        </span>
        {node.excludeCourses && node.excludeCourses.length > 0 && (
          <span className="text-gray-500 ml-2">
            excluding {node.excludeCourses.join(', ')}
          </span>
        )}
      </div>
    );
  }

  if (node.type === 'group' && node.children && node.children.length > 0) {
    const operator = node.operator || 'AND';
    const operatorLabel = operator === 'CHOOSE_N'
      ? `Choose ${node.selectCount || 1} of`
      : operator === 'OR'
        ? 'Any of'
        : 'All of';

    return (
      <div style={{ marginLeft: `${indent}px` }}>
        <div className="flex items-center text-sm font-medium text-gray-700 mb-1">
          <Users className="w-3 h-3 mr-2 text-green-600" />
          {operatorLabel}:
        </div>
        <div className="space-y-1">
          {node.children.map((child) => (
            <RequirementTreePreview key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center text-gray-400 text-sm italic" style={{ marginLeft: `${indent}px` }}>
      <Settings className="w-3 h-3 mr-2" />
      Empty group
    </div>
  );
};

const ProgramRequirementBuilder: React.FC<ProgramRequirementBuilderProps> = ({
  requirements,
  onChange,
  sectionTitle,
  error
}) => {
  const generateRequirementId = () => `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const addRequirement = (name: string, nodeType: 'course' | 'group' | 'level') => {
    let rootNode: ProgramRequirementNode;

    switch (nodeType) {
      case 'course':
        rootNode = createCourseNode();
        break;
      case 'group':
        rootNode = createGroupNode();
        break;
      case 'level':
        rootNode = createLevelNode();
        break;
    }

    const newRequirement: ProgramRequirement = {
      id: generateRequirementId(),
      name,
      expression: rootNode,
    };

    onChange([...requirements, newRequirement]);
  };

  const updateRequirement = (requirementId: string, updates: Partial<ProgramRequirement>) => {
    onChange(requirements.map(req =>
      req.id === requirementId ? { ...req, ...updates } : req
    ));
  };

  const removeRequirement = (requirementId: string) => {
    onChange(requirements.filter(req => req.id !== requirementId));
  };

  const duplicateRequirement = (requirementId: string) => {
    const reqToDuplicate = requirements.find(req => req.id === requirementId);
    if (!reqToDuplicate) return;

    const duplicatedReq: ProgramRequirement = {
      ...reqToDuplicate,
      id: generateRequirementId(),
      name: `${reqToDuplicate.name} (Copy)`,
      expression: cloneProgramRequirementTree(reqToDuplicate.expression),
    };

    onChange([...requirements, duplicatedReq]);
  };

  const updateNode = (requirementId: string, nodeId: string, updates: Partial<ProgramRequirementNode>) => {
    const requirement = requirements.find(req => req.id === requirementId);
    if (!requirement) return;

    const updatedExpression = updateNodeInTree(requirement.expression, nodeId, updates);
    updateRequirement(requirementId, { expression: updatedExpression });
  };

  const removeNode = (requirementId: string, nodeId: string) => {
    const requirement = requirements.find(req => req.id === requirementId);
    if (!requirement) return;

    const updatedExpression = removeNodeFromTree(requirement.expression, nodeId);
    if (updatedExpression) {
      updateRequirement(requirementId, { expression: updatedExpression });
    } else {
      // If root node was removed, remove the entire requirement
      removeRequirement(requirementId);
    }
  };

  const addChildNode = (requirementId: string, parentId: string, newNode: ProgramRequirementNode) => {
    const requirement = requirements.find(req => req.id === requirementId);
    if (!requirement) return;

    const updatedExpression = addNodeToGroup(requirement.expression, parentId, newNode);
    updateRequirement(requirementId, { expression: updatedExpression });
  };

  const duplicateNode = (requirementId: string) => {
    // For now, we'll create a duplicate requirement instead of duplicating within the tree
    duplicateRequirement(requirementId);
  };

  const totalEstimatedCredits = requirements.reduce((sum, req) =>
    sum + calculateEstimatedCredits(req.expression), 0
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium text-gray-900">{sectionTitle}</h3>
          <p className="text-sm text-gray-600 mt-1">
            Build flexible requirements using courses, groups, and level requirements
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => addRequirement('New Course Requirement', 'course')}
            className="px-3 py-2 text-sm bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200"
          >
            + Course Requirement
          </button>
          <button
            type="button"
            onClick={() => addRequirement('New Group Requirement', 'group')}
            className="px-3 py-2 text-sm bg-green-100 text-green-700 rounded-md hover:bg-green-200"
          >
            + Group Requirement
          </button>
          <button
            type="button"
            onClick={() => addRequirement('New Level Requirement', 'level')}
            className="px-3 py-2 text-sm bg-purple-100 text-purple-700 rounded-md hover:bg-purple-200"
          >
            + Level Requirement
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </div>
      )}

      {requirements.length === 0 && (
        <div className="text-center py-12 text-gray-500 border-2 border-dashed border-gray-300 rounded-lg">
          <Settings className="w-12 h-12 mx-auto mb-4 text-gray-400" />
          <p className="text-lg font-medium">No requirements defined</p>
          <p className="text-sm">Add requirements using the buttons above</p>
        </div>
      )}

      <div className="space-y-6">
        {requirements.map((requirement) => (
          <div key={requirement.id} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
            <div className="flex items-center justify-between mb-4">
              <div className="flex-1">
                <div className="font-medium text-lg text-gray-900">
                  {requirement.name}
                </div>
                <div className="mt-1 text-sm text-gray-600">
                  Estimated credits: {calculateEstimatedCredits(requirement.expression)}
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => duplicateRequirement(requirement.id)}
                  className="p-1 text-gray-400 hover:text-gray-600"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => removeRequirement(requirement.id)}
                  className="p-1 text-red-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <ProgramRequirementNodeComponent
              node={requirement.expression}
              depth={0}
              isLast={true}
              onUpdate={(nodeId, updates) => updateNode(requirement.id, nodeId, updates)}
              onRemove={(nodeId) => removeNode(requirement.id, nodeId)}
              onAddChild={(parentId, newNode) => addChildNode(requirement.id, parentId, newNode)}
              onDuplicate={() => duplicateNode(requirement.id)}
              showOperator={false}
            />
          </div>
        ))}
      </div>

      {requirements.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="text-sm font-medium text-blue-900 mb-2">{sectionTitle} Summary</h4>
          <div className="text-sm text-blue-800">
            <div className="flex items-center justify-between mb-3">
              <p className="font-medium">Total requirements: {requirements.length}</p>
              <p className="font-medium">Estimated credits: {totalEstimatedCredits}</p>
            </div>
            <div className="space-y-4">
              {requirements.map((req) => (
                <div key={req.id}>
                  <p className="font-medium text-blue-900 mb-2">{req.name}:</p>
                  <div className="bg-white rounded border p-3">
                    <RequirementTreePreview node={req.expression} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProgramRequirementBuilder;