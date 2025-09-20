'use client';

import { useState } from 'react';
import type { ProgramRequirementRule, CourseSelection, RequirementSectionType } from '../../../types/admin';
import { COMMON_DEPARTMENTS } from '../../../lib/constants/admin';
import { Search, Plus, Trash2, Copy, Settings, BookOpen } from 'lucide-react';

interface ProgramRequirementRuleBuilderProps {
  rules: ProgramRequirementRule[];
  onChange: (rules: ProgramRequirementRule[]) => void;
  sectionType: RequirementSectionType;
  error?: string;
}

interface CourseSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (courses: CourseSelection[]) => void;
  selectedCourses: CourseSelection[];
  multiple?: boolean;
}

// Mock course search - replace with actual API call
const searchCourses = async (query: string): Promise<CourseSelection[]> => {
  await new Promise(resolve => setTimeout(resolve, 300));

  const mockCourses: CourseSelection[] = [
    { courseId: 'comp-110', department: 'COMP', courseNumber: '110', courseName: 'Introduction to Programming', credits: 3, isRequired: true },
    { courseId: 'comp-120', department: 'COMP', courseNumber: '120', courseName: 'Programming Fundamentals', credits: 3, isRequired: true },
    { courseId: 'comp-130', department: 'COMP', courseNumber: '130', courseName: 'Discrete Mathematics', credits: 3, isRequired: true },
    { courseId: 'comp-140', department: 'COMP', courseNumber: '140', courseName: 'Data Structures', credits: 3, isRequired: true },
    { courseId: 'comp-150', department: 'COMP', courseNumber: '150', courseName: 'Computer Organization', credits: 3, isRequired: true },
    { courseId: 'comp-210', department: 'COMP', courseNumber: '210', courseName: 'Data Structures and Analysis', credits: 3, isRequired: false },
    { courseId: 'comp-283', department: 'COMP', courseNumber: '283', courseName: 'Discrete Structures', credits: 3, isRequired: false },
    { courseId: 'comp-311', department: 'COMP', courseNumber: '311', courseName: 'Computer Organization', credits: 3, isRequired: false },
    { courseId: 'math-231', department: 'MATH', courseNumber: '231', courseName: 'Calculus I', credits: 4, isRequired: false },
    { courseId: 'math-232', department: 'MATH', courseNumber: '232', courseName: 'Calculus II', credits: 4, isRequired: false },
    { courseId: 'math-233', department: 'MATH', courseNumber: '233', courseName: 'Calculus III', credits: 4, isRequired: false },
    { courseId: 'stat-155', department: 'STAT', courseNumber: '155', courseName: 'Introduction to Statistics', credits: 3, isRequired: false },
  ];

  return mockCourses.filter(course =>
    course.department.toLowerCase().includes(query.toLowerCase()) ||
    course.courseNumber.includes(query) ||
    course.courseName.toLowerCase().includes(query.toLowerCase())
  );
};

const CourseSelectionModal: React.FC<CourseSelectionModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  selectedCourses,
  multiple = true
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CourseSelection[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [tempSelected, setTempSelected] = useState<CourseSelection[]>(selectedCourses);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const results = await searchCourses(query);
      setSearchResults(results);
    } catch (error) {
      console.error('Error searching courses:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const toggleCourse = (course: CourseSelection) => {
    if (multiple) {
      const isSelected = tempSelected.some(c => c.courseId === course.courseId);
      if (isSelected) {
        setTempSelected(tempSelected.filter(c => c.courseId !== course.courseId));
      } else {
        setTempSelected([...tempSelected, course]);
      }
    } else {
      setTempSelected([course]);
    }
  };

  const handleConfirm = () => {
    onSelect(tempSelected);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-screen items-end justify-center px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" onClick={onClose} />

        <div className="inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-2xl sm:w-full">
          <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-medium text-gray-900">Select Courses</h3>
              <button
                type="button"
                onClick={onClose}
                className="text-gray-400 hover:text-gray-600"
              >
                ×
              </button>
            </div>

            {/* Search */}
            <div className="mb-4">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="Search courses..."
                  className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
                />
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              </div>
            </div>

            {/* Selected Courses */}
            {tempSelected.length > 0 && (
              <div className="mb-4 p-3 bg-blue-50 rounded-md">
                <h4 className="text-sm font-medium text-blue-900 mb-2">
                  Selected ({tempSelected.length}):
                </h4>
                <div className="flex flex-wrap gap-2">
                  {tempSelected.map((course) => (
                    <span
                      key={course.courseId}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800"
                    >
                      {course.department} {course.courseNumber}
                      <button
                        type="button"
                        onClick={() => toggleCourse(course)}
                        className="ml-1 inline-flex items-center justify-center w-4 h-4 text-blue-600 hover:text-blue-800"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Search Results */}
            <div className="max-h-64 overflow-y-auto">
              {isSearching ? (
                <div className="text-center py-4 text-gray-500">Searching...</div>
              ) : searchResults.length > 0 ? (
                <div className="space-y-2">
                  {searchResults.map((course) => {
                    const isSelected = tempSelected.some(c => c.courseId === course.courseId);
                    return (
                      <button
                        key={course.courseId}
                        type="button"
                        onClick={() => toggleCourse(course)}
                        className={`w-full text-left p-3 rounded-md border transition-colors ${
                          isSelected
                            ? 'bg-blue-50 border-blue-200'
                            : 'bg-white border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-medium">
                              {course.department} {course.courseNumber}
                            </div>
                            <div className="text-sm text-gray-600">{course.courseName}</div>
                          </div>
                          <div className="text-sm text-gray-500">
                            {course.credits} credits
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : searchQuery.length >= 2 ? (
                <div className="text-center py-4 text-gray-500">No courses found</div>
              ) : (
                <div className="text-center py-4 text-gray-500">
                  Type at least 2 characters to search
                </div>
              )}
            </div>
          </div>

          <div className="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
            <button
              type="button"
              onClick={handleConfirm}
              className="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-blue-600 text-base font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 sm:ml-3 sm:w-auto sm:text-sm"
            >
              Confirm Selection
            </button>
            <button
              type="button"
              onClick={onClose}
              className="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface RuleComponentProps {
  rule: ProgramRequirementRule;
  onChange: (rule: ProgramRequirementRule) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}

const RuleComponent: React.FC<RuleComponentProps> = ({ rule, onChange, onRemove, onDuplicate }) => {
  const [showCourseModal, setShowCourseModal] = useState(false);

  const updateRule = (updates: Partial<ProgramRequirementRule>) => {
    onChange({ ...rule, ...updates });
  };

  const handleCourseSelection = (courses: CourseSelection[]) => {
    if (rule.type === 'specific_courses') {
      updateRule({ courses });
    } else if (rule.type === 'choose_from_list') {
      updateRule({ courseOptions: courses });
    }
  };

  const renderRuleContent = () => {
    switch (rule.type) {
      case 'specific_courses':
        return (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Required Courses
              </label>
              <button
                type="button"
                onClick={() => setShowCourseModal(true)}
                className="flex items-center px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
              >
                <BookOpen className="w-4 h-4 mr-2" />
                {rule.courses && rule.courses.length > 0
                  ? `${rule.courses.length} courses selected`
                  : 'Select courses'
                }
              </button>

              {rule.courses && rule.courses.length > 0 && (
                <div className="mt-3 space-y-2">
                  {rule.courses.map((course, index) => (
                    <div key={course.courseId} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                      <span className="text-sm">
                        {course.department} {course.courseNumber}: {course.courseName}
                      </span>
                      <span className="text-xs text-gray-500">{course.credits} credits</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      case 'choose_from_list':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Number to Select
                </label>
                <input
                  type="number"
                  min="1"
                  value={rule.selectCount || 1}
                  onChange={(e) => updateRule({ selectCount: parseInt(e.target.value) || 1 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Course Options
              </label>
              <button
                type="button"
                onClick={() => setShowCourseModal(true)}
                className="flex items-center px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-50"
              >
                <BookOpen className="w-4 h-4 mr-2" />
                {rule.courseOptions && rule.courseOptions.length > 0
                  ? `${rule.courseOptions.length} options available`
                  : 'Select course options'
                }
              </button>

              {rule.courseOptions && rule.courseOptions.length > 0 && (
                <div className="mt-3 space-y-2">
                  {rule.courseOptions.map((course) => (
                    <div key={course.courseId} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                      <span className="text-sm">
                        {course.department} {course.courseNumber}: {course.courseName}
                      </span>
                      <span className="text-xs text-gray-500">{course.credits} credits</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      case 'level_requirement':
        return (
          <div className="space-y-4">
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
                  value={rule.minLevel || 300}
                  onChange={(e) => updateRule({ minLevel: parseInt(e.target.value) || 300 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Number of Courses
                </label>
                <input
                  type="number"
                  min="1"
                  value={rule.courseCount || 1}
                  onChange={(e) => updateRule({ courseCount: parseInt(e.target.value) || 1 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Department (optional)
              </label>
              <select
                value={rule.department || ''}
                onChange={(e) => updateRule({ department: e.target.value || undefined })}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
              >
                <option value="">Any Department</option>
                {COMMON_DEPARTMENTS.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>
          </div>
        );

      case 'credit_requirement':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Minimum Credits
                </label>
                <input
                  type="number"
                  min="1"
                  value={rule.minCredits || 3}
                  onChange={(e) => updateRule({ minCredits: parseInt(e.target.value) || 3 })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Maximum Credits (optional)
                </label>
                <input
                  type="number"
                  min="1"
                  value={rule.maxCredits || ''}
                  onChange={(e) => updateRule({ maxCredits: parseInt(e.target.value) || undefined })}
                  className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                />
              </div>
            </div>
          </div>
        );

      default:
        return <div className="text-gray-500">Unknown rule type</div>;
    }
  };

  const getRuleTypeLabel = (type: string) => {
    switch (type) {
      case 'specific_courses': return 'Specific Courses';
      case 'choose_from_list': return 'Choose from List';
      case 'level_requirement': return 'Level Requirement';
      case 'credit_requirement': return 'Credit Requirement';
      default: return type;
    }
  };

  return (
    <div className="border border-gray-300 rounded-lg p-4 bg-white">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-3">
          <span className="text-sm font-medium text-gray-900">
            {getRuleTypeLabel(rule.type)}
          </span>
          <span className="px-2 py-1 text-xs bg-gray-100 text-gray-600 rounded">
            Rule
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={onDuplicate}
            className="p-1 text-gray-400 hover:text-gray-600"
            title="Duplicate rule"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1 text-red-400 hover:text-red-600"
            title="Remove rule"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Rule Description
          </label>
          <input
            type="text"
            value={rule.description}
            onChange={(e) => updateRule({ description: e.target.value })}
            placeholder="Brief description of this requirement..."
            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
          />
        </div>

        {renderRuleContent()}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Additional Notes (optional)
          </label>
          <textarea
            rows={2}
            value={rule.notes || ''}
            onChange={(e) => updateRule({ notes: e.target.value })}
            placeholder="Any additional requirements or clarifications..."
            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
          />
        </div>
      </div>

      <CourseSelectionModal
        isOpen={showCourseModal}
        onClose={() => setShowCourseModal(false)}
        onSelect={handleCourseSelection}
        selectedCourses={rule.type === 'specific_courses' ? (rule.courses || []) : (rule.courseOptions || [])}
        multiple={true}
      />
    </div>
  );
};

const ProgramRequirementRuleBuilder: React.FC<ProgramRequirementRuleBuilderProps> = ({
  rules,
  onChange,
  sectionType,
  error
}) => {
  const generateRuleId = () => `rule_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const addRule = (type: ProgramRequirementRule['type']) => {
    const newRule: ProgramRequirementRule = {
      id: generateRuleId(),
      type,
      description: '',
      courses: type === 'specific_courses' ? [] : undefined,
      courseOptions: type === 'choose_from_list' ? [] : undefined,
      selectCount: type === 'choose_from_list' ? 1 : undefined,
      minLevel: type === 'level_requirement' ? 300 : undefined,
      courseCount: type === 'level_requirement' ? 1 : undefined,
      minCredits: type === 'credit_requirement' ? 3 : undefined,
    };
    onChange([...rules, newRule]);
  };

  const updateRule = (index: number, updatedRule: ProgramRequirementRule) => {
    const updatedRules = [...rules];
    updatedRules[index] = updatedRule;
    onChange(updatedRules);
  };

  const removeRule = (index: number) => {
    onChange(rules.filter((_, i) => i !== index));
  };

  const duplicateRule = (index: number) => {
    const ruleToDuplicate = rules[index];
    const duplicatedRule: ProgramRequirementRule = {
      ...ruleToDuplicate,
      id: generateRuleId(),
      description: `${ruleToDuplicate.description} (Copy)`
    };
    const updatedRules = [...rules];
    updatedRules.splice(index + 1, 0, duplicatedRule);
    onChange(updatedRules);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium text-gray-900">{sectionType} Rules</h3>
          <p className="text-sm text-gray-600 mt-1">
            Define the specific requirements for this section of the program
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => addRule('specific_courses')}
            className="px-3 py-2 text-sm bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200"
          >
            + Specific Courses
          </button>
          <button
            type="button"
            onClick={() => addRule('choose_from_list')}
            className="px-3 py-2 text-sm bg-green-100 text-green-700 rounded-md hover:bg-green-200"
          >
            + Choose From List
          </button>
          <button
            type="button"
            onClick={() => addRule('level_requirement')}
            className="px-3 py-2 text-sm bg-purple-100 text-purple-700 rounded-md hover:bg-purple-200"
          >
            + Level Requirement
          </button>
          <button
            type="button"
            onClick={() => addRule('credit_requirement')}
            className="px-3 py-2 text-sm bg-orange-100 text-orange-700 rounded-md hover:bg-orange-200"
          >
            + Credit Requirement
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </div>
      )}

      {rules.length === 0 && (
        <div className="text-center py-8 text-gray-500 border-2 border-dashed border-gray-300 rounded-lg">
          <Settings className="w-8 h-8 mx-auto mb-3 text-gray-400" />
          <p className="text-lg font-medium">No requirements defined</p>
          <p className="text-sm">Add requirements using the buttons above</p>
        </div>
      )}

      <div className="space-y-4">
        {rules.map((rule, index) => (
          <RuleComponent
            key={rule.id}
            rule={rule}
            onChange={(updatedRule) => updateRule(index, updatedRule)}
            onRemove={() => removeRule(index)}
            onDuplicate={() => duplicateRule(index)}
          />
        ))}
      </div>

      {rules.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h4 className="text-sm font-medium text-blue-900 mb-2">Section Summary</h4>
          <div className="text-sm text-blue-800 space-y-1">
            <p>Total rules: {rules.length}</p>
            <p>
              Estimated credits: {rules.reduce((total, rule) => {
                if (rule.type === 'specific_courses' && rule.courses) {
                  return total + rule.courses.reduce((sum, course) => sum + course.credits, 0);
                }
                if (rule.type === 'credit_requirement' && rule.minCredits) {
                  return total + rule.minCredits;
                }
                return total;
              }, 0)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProgramRequirementRuleBuilder;