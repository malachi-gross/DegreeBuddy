'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ProgramRequirementRule, CourseSelection, RequirementSectionType, AdminCourse } from '../../../types/admin';
import { adminCourseApi } from '../../../lib/admin-api';
import { departmentApi } from '@/lib/api';
import { Search, Trash2, Copy, Settings } from 'lucide-react';

interface ProgramRequirementRuleBuilderProps {
  rules: ProgramRequirementRule[];
  onChange: (rules: ProgramRequirementRule[]) => void;
  sectionType: RequirementSectionType;
  error?: string;
}


// Real course search using the API
const searchCourses = async (query: string): Promise<CourseSelection[]> => {
  try {
    console.log('Searching for courses with query:', query);
    const courses = await adminCourseApi.getAll({
      is_active: undefined, // Get all courses, not just active ones
    });

    console.log('Got courses from API:', courses?.length || 0, 'courses');
    console.log('First course sample:', courses?.[0]);

    if (!courses || courses.length === 0) {
      console.warn('No courses returned from API');
      return [];
    }

    // Filter courses based on the search query
    const filteredCourses = courses.filter((course: AdminCourse) =>
      course.department.toLowerCase().includes(query.toLowerCase()) ||
      course.courseNumber.toLowerCase().includes(query.toLowerCase()) ||
      course.courseName.toLowerCase().includes(query.toLowerCase())
    );

    console.log('Filtered courses:', filteredCourses.length, 'matches for query:', query);

    // Transform API response to CourseSelection format
    return filteredCourses.map((course: AdminCourse) => ({
      courseId: course.id!,
      department: course.department,
      courseNumber: course.courseNumber,
      courseName: course.courseName,
      credits: course.credits,
      isRequired: false, // Default to false, will be set by user
    }));
  } catch (error) {
    console.error('Error searching courses:', error);
    return [];
  }
};


interface RuleComponentProps {
  rule: ProgramRequirementRule;
  onChange: (rule: ProgramRequirementRule) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}

const RuleComponent: React.FC<RuleComponentProps> = ({ rule, onChange, onRemove, onDuplicate }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CourseSelection[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Fetch departments for the level requirement dropdown
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getPublicDepartments(),
  });

  const updateRule = (updates: Partial<ProgramRequirementRule>) => {
    onChange({ ...rule, ...updates });
  };

  const handleSearch = async (query: string) => {
    console.log('Inline search called with query:', query);
    setSearchQuery(query);
    if (query.trim().length < 2) {
      setSearchResults([]);
      console.log('Query too short, clearing results');
      return;
    }

    setIsSearching(true);
    console.log('Starting inline search...');
    try {
      const results = await searchCourses(query);
      console.log('Inline search completed, setting results:', results.length, 'courses');
      setSearchResults(results);
    } catch (error) {
      console.error('Error searching courses:', error);
    } finally {
      setIsSearching(false);
      console.log('Inline search finished');
    }
  };

  const addCourse = (course: CourseSelection) => {
    const currentCourses = rule.type === 'specific_courses'
      ? rule.courses || []
      : rule.courseOptions || [];

    // Check if course is already added
    if (currentCourses.some(c => c.courseId === course.courseId)) {
      return;
    }

    const updatedCourses = [...currentCourses, course];

    if (rule.type === 'specific_courses') {
      updateRule({ courses: updatedCourses });
    } else if (rule.type === 'choose_from_list') {
      updateRule({ courseOptions: updatedCourses });
    }

    // Clear search after adding
    setSearchQuery('');
    setSearchResults([]);
  };

  const removeCourse = (courseId: string) => {
    const currentCourses = rule.type === 'specific_courses'
      ? rule.courses || []
      : rule.courseOptions || [];

    const updatedCourses = currentCourses.filter(c => c.courseId !== courseId);

    if (rule.type === 'specific_courses') {
      updateRule({ courses: updatedCourses });
    } else if (rule.type === 'choose_from_list') {
      updateRule({ courseOptions: updatedCourses });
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

              {/* Inline Course Search */}
              <div className="border border-gray-300 rounded-lg p-4 bg-gray-50">
                <div className="relative mb-3">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => handleSearch(e.target.value)}
                    placeholder="Search for courses to add..."
                    className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                  />
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                </div>

                {/* Search Results */}
                {searchQuery.length >= 2 && (
                  <div className="max-h-48 overflow-y-auto mb-3">
                    {isSearching ? (
                      <div className="flex items-center justify-center py-4">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                        <span className="ml-2 text-sm text-gray-700">Searching...</span>
                      </div>
                    ) : searchResults.length > 0 ? (
                      <div className="space-y-2">
                        {searchResults.map((course) => (
                          <button
                            key={course.courseId}
                            type="button"
                            onClick={() => addCourse(course)}
                            className="w-full text-left p-3 bg-white border border-gray-200 rounded-md hover:bg-gray-50 hover:border-gray-300 transition-colors"
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="font-medium text-sm text-gray-900">
                                  {course.department} {course.courseNumber}
                                </div>
                                <div className="text-xs text-gray-700 truncate">{course.courseName}</div>
                              </div>
                              <div className="text-xs text-gray-700">
                                {course.credits} credits
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-4 text-sm text-gray-700">
                        No courses found
                      </div>
                    )}
                  </div>
                )}

                {searchQuery.length > 0 && searchQuery.length < 2 && (
                  <div className="text-center py-2 text-xs text-gray-700">
                    Type at least 2 characters to search
                  </div>
                )}
              </div>

              {/* Selected Courses */}
              {rule.courses && rule.courses.length > 0 && (
                <div className="mt-3">
                  <div className="text-sm font-medium text-gray-700 mb-2">
                    Selected Courses ({rule.courses.length})
                  </div>
                  <div className="space-y-2">
                    {rule.courses.map((course) => (
                      <div key={course.courseId} className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-md">
                        <div>
                          <div className="font-medium text-sm text-gray-900">
                            {course.department} {course.courseNumber}
                          </div>
                          <div className="text-xs text-gray-700">{course.courseName}</div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs text-gray-700">{course.credits} credits</span>
                          <button
                            type="button"
                            onClick={() => removeCourse(course.courseId)}
                            className="text-red-600 hover:text-red-800 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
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

              {/* Inline Course Search */}
              <div className="border border-gray-300 rounded-lg p-4 bg-gray-50">
                <div className="relative mb-3">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => handleSearch(e.target.value)}
                    placeholder="Search for course options to add..."
                    className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
                  />
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                </div>

                {/* Search Results */}
                {searchQuery.length >= 2 && (
                  <div className="max-h-48 overflow-y-auto mb-3">
                    {isSearching ? (
                      <div className="flex items-center justify-center py-4">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                        <span className="ml-2 text-sm text-gray-700">Searching...</span>
                      </div>
                    ) : searchResults.length > 0 ? (
                      <div className="space-y-2">
                        {searchResults.map((course) => (
                          <button
                            key={course.courseId}
                            type="button"
                            onClick={() => addCourse(course)}
                            className="w-full text-left p-3 bg-white border border-gray-200 rounded-md hover:bg-gray-50 hover:border-gray-300 transition-colors"
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="font-medium text-sm text-gray-900">
                                  {course.department} {course.courseNumber}
                                </div>
                                <div className="text-xs text-gray-700 truncate">{course.courseName}</div>
                              </div>
                              <div className="text-xs text-gray-700">
                                {course.credits} credits
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-4 text-sm text-gray-700">
                        No courses found
                      </div>
                    )}
                  </div>
                )}

                {searchQuery.length > 0 && searchQuery.length < 2 && (
                  <div className="text-center py-2 text-xs text-gray-700">
                    Type at least 2 characters to search
                  </div>
                )}
              </div>

              {/* Selected Course Options */}
              {rule.courseOptions && rule.courseOptions.length > 0 && (
                <div className="mt-3">
                  <div className="text-sm font-medium text-gray-700 mb-2">
                    Course Options ({rule.courseOptions.length})
                  </div>
                  <div className="space-y-2">
                    {rule.courseOptions.map((course) => (
                      <div key={course.courseId} className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-md">
                        <div>
                          <div className="font-medium text-sm text-gray-900">
                            {course.department} {course.courseNumber}
                          </div>
                          <div className="text-xs text-gray-700">{course.courseName}</div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs text-gray-700">{course.credits} credits</span>
                          <button
                            type="button"
                            onClick={() => removeCourse(course.courseId)}
                            className="text-red-600 hover:text-red-800 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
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
                {departments.map((dept: { id: number; code: string; name: string | null }) => (
                  <option key={dept.code} value={dept.code}>{dept.code}</option>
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
        return <div className="text-gray-700">Unknown rule type</div>;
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
          <span className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded">
            Rule
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={onDuplicate}
            className="p-1 text-gray-400 hover:text-gray-700"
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

    </div>
  );
};

const ProgramRequirementRuleBuilder: React.FC<ProgramRequirementRuleBuilderProps> = ({
  rules,
  onChange,
  sectionType,
  error
}) => {
  // Fetch departments
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getPublicDepartments(),
  });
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
          <p className="text-sm text-gray-700 mt-1">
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
        <div className="text-center py-8 text-gray-700 border-2 border-dashed border-gray-300 rounded-lg">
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