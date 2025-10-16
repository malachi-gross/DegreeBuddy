'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { AdminCourse, CourseSearchFilters } from '../../../types/admin';
import { adminCourseApi, adminStatsApi } from '../../../lib/admin-api';
import { departmentApi } from '@/lib/api';
import { formatGenEdFulfillments, getGenEdBadgeClasses } from '../../../lib/utils/genEdFormatting';
import {
  Search,
  Plus,
  Filter,
  Edit,
  Trash2,
  Eye,
  MoreVertical,
  BookOpen,
  Users,
  Clock,
  Download,
  Upload,
  Loader2,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

export default function CoursesManagementPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<CourseSearchFilters>({});
  const [showFilters, setShowFilters] = useState(false);
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'name' | 'department' | 'updated'>('updated');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const coursesPerPage = 50;

  const queryClient = useQueryClient();

  // Refresh function to invalidate all course-related queries
  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
    queryClient.invalidateQueries({ queryKey: ['admin-course-stats'] });
    setCurrentPage(1); // Reset to first page on refresh
  };

  // Fetch courses
  const { data: courses = [], isLoading, error } = useQuery({
    queryKey: ['admin-courses', filters],
    queryFn: () => adminCourseApi.getAll({
      department: filters.department,
      is_active: undefined, // Get all courses, filter client-side for now
    }),
  });

  // Fetch stats
  const { data: stats } = useQuery({
    queryKey: ['admin-course-stats'],
    queryFn: adminStatsApi.getCourseStats,
  });

  // Fetch departments
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getPublicDepartments(),
  });

  // Mutations
  const deleteMutation = useMutation({
    mutationFn: adminCourseApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['admin-course-stats'] });
    },
  });

  const bulkMutation = useMutation({
    mutationFn: ({ operation, ids }: { operation: 'activate' | 'deactivate' | 'delete'; ids: string[] }) =>
      adminCourseApi.bulkOperation(operation, ids),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['admin-course-stats'] });
      setSelectedCourses([]);
    },
  });

  // Enhanced search function for better department + course number matching
  const searchCourse = (course: AdminCourse, query: string): { matches: boolean; score: number } => {
    if (!query) return { matches: true, score: 0 };

    const queryLower = query.toLowerCase().trim();
    const department = course.department.toLowerCase();
    const courseNumber = course.courseNumber;
    const courseName = course.courseName.toLowerCase();

    // Check for exact department + course number match (e.g., "COMP 210", "comp210", "COMP210")
    const deptCoursePattern = /^([a-zA-Z]+)\s*(\d+[a-zA-Z]*)\s*$/;
    const match = queryLower.match(deptCoursePattern);

    if (match) {
      const [, queryDept, queryCourseNum] = match;
      // Exact match for department + course number
      if (department === queryDept && courseNumber.toLowerCase() === queryCourseNum.toLowerCase()) {
        return { matches: true, score: 100 }; // Highest priority
      }

      // Partial match for department + course number
      if (department.includes(queryDept) && courseNumber.toLowerCase().includes(queryCourseNum.toLowerCase())) {
        return { matches: true, score: 80 };
      }
    }

    // Exact department match
    if (department === queryLower) {
      return { matches: true, score: 70 };
    }

    // Exact course number match
    if (courseNumber.toLowerCase() === queryLower) {
      return { matches: true, score: 65 };
    }

    // Course name starts with query
    if (courseName.startsWith(queryLower)) {
      return { matches: true, score: 60 };
    }

    // Department starts with query
    if (department.startsWith(queryLower)) {
      return { matches: true, score: 55 };
    }

    // Course number starts with query
    if (courseNumber.toLowerCase().startsWith(queryLower)) {
      return { matches: true, score: 50 };
    }

    // Contains matches (lower priority)
    if (department.includes(queryLower) ||
      courseNumber.toLowerCase().includes(queryLower) ||
      courseName.includes(queryLower)) {
      return { matches: true, score: 20 };
    }

    return { matches: false, score: 0 };
  };

  // Filter and sort courses
  const filteredCourses = useMemo(() => {
    const filtered = courses.filter((course: AdminCourse) => {
      // Search filter with enhanced matching
      if (searchQuery) {
        const searchResult = searchCourse(course, searchQuery);
        if (!searchResult.matches) {
          return false;
        }
      }

      // Department filter
      if (filters.department && course.department !== filters.department) {
        return false;
      }

      // Credits filter
      if (filters.credits && course.credits !== filters.credits) {
        return false;
      }

      // Grading status filter
      if (filters.gradingStatus && course.gradingStatus !== filters.gradingStatus) {
        return false;
      }

      // Gen-ed filter
      if (filters.genEd && !course.genEdFulfillments.includes(filters.genEd)) {
        return false;
      }

      // Level filter
      if (filters.level !== undefined) {
        const courseLevel = parseInt(course.courseNumber.charAt(0));
        if (courseLevel !== filters.level) {
          return false;
        }
      }

      // No requisites filter
      if (filters.noRequisites && course.requisites && course.requisites.length > 0) {
        return false;
      }

      return true;
    });

    // Sort courses with search relevance priority
    filtered.sort((a: AdminCourse, b: AdminCourse) => {
      // If there's a search query, prioritize by search score first
      if (searchQuery) {
        const scoreA = searchCourse(a, searchQuery).score;
        const scoreB = searchCourse(b, searchQuery).score;
        if (scoreA !== scoreB) {
          return scoreB - scoreA; // Higher score first
        }
      }

      // Then apply regular sorting
      let comparison = 0;

      switch (sortBy) {
        case 'name':
          comparison = a.courseName.localeCompare(b.courseName);
          break;
        case 'department':
          comparison = a.department.localeCompare(b.department) ||
            a.courseNumber.localeCompare(b.courseNumber);
          break;
        case 'updated':
          comparison = new Date(a.updatedAt || '').getTime() - new Date(b.updatedAt || '').getTime();
          break;
      }

      return sortOrder === 'asc' ? comparison : -comparison;
    });

    return filtered;
  }, [courses, searchQuery, filters, sortBy, sortOrder]);

  // Pagination calculations
  const totalCourses = filteredCourses.length;
  const totalPages = Math.ceil(totalCourses / coursesPerPage);
  const startIndex = (currentPage - 1) * coursesPerPage;
  const endIndex = startIndex + coursesPerPage;
  const paginatedCourses = filteredCourses.slice(startIndex, endIndex);

  // Reset to first page when filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filters]);

  // Pagination handlers
  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const goToPrevPage = () => {
    setCurrentPage(prev => Math.max(1, prev - 1));
  };

  const goToNextPage = () => {
    setCurrentPage(prev => Math.min(totalPages, prev + 1));
  };

  const handleSelectCourse = (courseId: string) => {
    setSelectedCourses(prev =>
      prev.includes(courseId)
        ? prev.filter(id => id !== courseId)
        : [...prev, courseId]
    );
  };

  const handleSelectAll = () => {
    setSelectedCourses(
      selectedCourses.length === paginatedCourses.length && selectedCourses.every(id => paginatedCourses.some((course: AdminCourse) => course.id === id))
        ? selectedCourses.filter(id => !paginatedCourses.some((course: AdminCourse) => course.id === id))
        : [...selectedCourses, ...paginatedCourses.map((course: AdminCourse) => course.id!).filter((id: string) => !selectedCourses.includes(id))]
    );
  };

  const handleBulkAction = async (action: 'activate' | 'deactivate' | 'delete') => {
    if (selectedCourses.length === 0) return;

    try {
      await bulkMutation.mutateAsync({ operation: action, ids: selectedCourses });
    } catch (error) {
      console.error(`Error performing bulk ${action}:`, error);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (confirm('Are you sure you want to delete this course?')) {
      try {
        await deleteMutation.mutateAsync(courseId);
      } catch (error) {
        console.error('Error deleting course:', error);
      }
    }
  };

  // Error state
  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6">
          <div className="flex items-center">
            <AlertCircle className="w-6 h-6 text-red-500 mr-3" />
            <div>
              <h3 className="text-lg font-medium text-red-800">Error Loading Courses</h3>
              <p className="text-red-600 mt-1">
                {error instanceof Error ? error.message : 'Failed to load courses'}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Courses Dashboard</h1>
            <p className="text-gray-700 mt-1">
              Manage and organize courses in your institution
            </p>
          </div>
          <div className="flex items-center space-x-3">
            <button
              onClick={handleRefresh}
              className="flex items-center px-3 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              title="Refresh course data"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <Link
              href="/admin/courses/new"
              className="flex items-center px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700"
            >
              <Plus className="w-4 h-4 mr-2" />
              New Course
            </Link>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <BookOpen className="w-8 h-8 text-blue-500" />
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-700">Total Courses</p>
                <p className="text-2xl font-bold text-gray-900">
                  {stats?.total ?? <Loader2 className="w-6 h-6 animate-spin" />}
                </p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-700">Active</p>
                <p className="text-2xl font-bold text-gray-900">
                  {stats?.active ?? <Loader2 className="w-6 h-6 animate-spin" />}
                </p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                <div className="w-3 h-3 bg-gray-500 rounded-full"></div>
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-700">Inactive</p>
                <p className="text-2xl font-bold text-gray-900">
                  {stats?.inactive ?? <Loader2 className="w-6 h-6 animate-spin" />}
                </p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <Users className="w-8 h-8 text-purple-500" />
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-700">Departments</p>
                <p className="text-2xl font-bold text-gray-900">
                  {stats?.departments ?? <Loader2 className="w-6 h-6 animate-spin" />}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="bg-white rounded-lg border p-6 mb-6">
        <div className="flex items-center space-x-4 mb-4">
          <div className="flex-1 relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search courses by name, code, department, or exact course (e.g., 'COMP 210')..."
              className="block w-full pl-12 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
            />
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center px-4 py-2 text-sm border rounded-md transition-colors ${showFilters || Object.keys(filters).length > 0
              ? 'bg-blue-50 text-blue-700 border-blue-300'
              : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
          >
            <Filter className="w-4 h-4 mr-2" />
            Filters
          </button>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Department
              </label>
              <select
                value={filters.department || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, department: e.target.value || undefined }))}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">All Departments</option>
                {departments.map(dept => (
                  <option key={dept.code} value={dept.code}>{dept.code}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Level
              </label>
              <select
                value={filters.level || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, level: e.target.value ? Number(e.target.value) : undefined }))}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">Any Level</option>
                <option value="1">100-level</option>
                <option value="2">200-level</option>
                <option value="3">300-level</option>
                <option value="4">400-level</option>
                <option value="5">500-level</option>
                <option value="6">600-level</option>
                <option value="7">700-level</option>
                <option value="8">800-level</option>
                <option value="9">900-level</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Credits
              </label>
              <select
                value={filters.credits || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, credits: e.target.value ? Number(e.target.value) : undefined }))}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">Any Credits</option>
                <option value="1">1 Credit</option>
                <option value="3">3 Credits</option>
                <option value="4">4 Credits</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Grading
              </label>
              <select
                value={filters.gradingStatus || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, gradingStatus: e.target.value as any || undefined }))}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">Any Grading</option>
                <option value="Letter Grade">Letter Grade</option>
                <option value="Pass/Fail">Pass/Fail</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={filters.noRequisites || false}
                  onChange={(e) => setFilters(prev => ({ ...prev, noRequisites: e.target.checked }))}
                  className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700">No Prerequisites</span>
              </label>
            </div>
            <div className="flex items-end">
              <button
                onClick={() => setFilters({})}
                className="w-full px-3 py-2 text-sm text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
              >
                Clear Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Actions */}
      {selectedCourses.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-blue-900">
              {selectedCourses.length} course(s) selected
            </span>
            <div className="flex space-x-2">
              <button
                onClick={() => handleBulkAction('activate')}
                className="px-3 py-1 text-sm text-green-700 bg-green-100 rounded hover:bg-green-200"
              >
                Activate
              </button>
              <button
                onClick={() => handleBulkAction('deactivate')}
                className="px-3 py-1 text-sm text-yellow-700 bg-yellow-100 rounded hover:bg-yellow-200"
              >
                Deactivate
              </button>
              <button
                onClick={() => handleBulkAction('delete')}
                className="px-3 py-1 text-sm text-red-700 bg-red-100 rounded hover:bg-red-200"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Course Table */}
      <div className="bg-white rounded-lg border overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center space-x-4">
            <label className="flex items-center">
              <input
                type="checkbox"
                checked={paginatedCourses.length > 0 && paginatedCourses.every((course: AdminCourse) => selectedCourses.includes(course.id!))}
                onChange={handleSelectAll}
                className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
              />
              <span className="ml-2 text-sm text-gray-700">Select All</span>
            </label>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm text-gray-700">
              Showing {startIndex + 1}-{Math.min(endIndex, totalCourses)} of {totalCourses} courses
            </span>
            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split('-');
                setSortBy(field as any);
                setSortOrder(order as any);
              }}
              className="text-sm border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
            >
              <option value="updated-desc">Recently Updated</option>
              <option value="updated-asc">Oldest Updated</option>
              <option value="name-asc">Name A-Z</option>
              <option value="name-desc">Name Z-A</option>
              <option value="department-asc">Department A-Z</option>
              <option value="department-desc">Department Z-A</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Course
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Credits
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Gen Ed
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Updated
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-700 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600" />
                    <p className="mt-2 text-gray-700">Loading courses...</p>
                  </td>
                </tr>
              ) : paginatedCourses.map((course: AdminCourse) => (
                <tr key={course.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        checked={selectedCourses.includes(course.id!)}
                        onChange={() => handleSelectCourse(course.id!)}
                        className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 mr-3"
                      />
                      <div>
                        <div className="text-sm font-medium text-gray-900">
                          {course.department} {course.courseNumber}
                        </div>
                        <div className="text-sm text-gray-700 max-w-xs truncate">
                          {course.courseName}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {course.credits}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex flex-wrap gap-1">
                      {course.genEdFulfillments.slice(0, 2).map((fulfillment: string) => (
                        <span
                          key={fulfillment}
                          className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800"
                        >
                          {fulfillment}
                        </span>
                      ))}
                      {course.genEdFulfillments.length > 2 && (
                        <span className="text-xs text-gray-700">
                          +{course.genEdFulfillments.length - 2}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${course.isActive
                      ? 'bg-green-100 text-green-800'
                      : 'bg-gray-100 text-gray-800'
                      }`}>
                      {course.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                    <div className="flex items-center">
                      <Clock className="w-3 h-3 mr-1" />
                      {new Date(course.updatedAt || '').toLocaleDateString()}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <div className="flex items-center justify-end space-x-2">
                      <Link
                        href={`/admin/courses/${course.id}/view`}
                        className="text-blue-600 hover:text-blue-900"
                        title="View course"
                      >
                        <Eye className="w-4 h-4" />
                      </Link>
                      <Link
                        href={`/admin/courses/${course.id}/edit`}
                        className="text-gray-700 hover:text-gray-900"
                        title="Edit course"
                      >
                        <Edit className="w-4 h-4" />
                      </Link>
                      <button
                        onClick={() => handleDeleteCourse(course.id!)}
                        disabled={deleteMutation.isPending}
                        className="text-red-600 hover:text-red-900 disabled:opacity-50"
                        title="Delete course"
                      >
                        {deleteMutation.isPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <div className="flex items-center text-sm text-gray-700">
              Page {currentPage} of {totalPages}
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={goToPrevPage}
                disabled={currentPage === 1}
                className="flex items-center px-3 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4 mr-1" />
                Previous
              </button>

              <div className="flex items-center space-x-1">
                {[...Array(Math.min(5, totalPages))].map((_, i) => {
                  let pageNumber;
                  if (totalPages <= 5) {
                    pageNumber = i + 1;
                  } else if (currentPage <= 3) {
                    pageNumber = i + 1;
                  } else if (currentPage >= totalPages - 2) {
                    pageNumber = totalPages - 4 + i;
                  } else {
                    pageNumber = currentPage - 2 + i;
                  }

                  return (
                    <button
                      key={pageNumber}
                      onClick={() => goToPage(pageNumber)}
                      className={`px-3 py-2 text-sm rounded-md ${currentPage === pageNumber
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50'
                        }`}
                    >
                      {pageNumber}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={goToNextPage}
                disabled={currentPage === totalPages}
                className="flex items-center px-3 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="w-4 h-4 ml-1" />
              </button>
            </div>
          </div>
        )}

        {filteredCourses.length === 0 && (
          <div className="text-center py-12">
            <BookOpen className="w-12 h-12 mx-auto text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No courses found</h3>
            <p className="text-gray-700">
              {searchQuery || Object.keys(filters).length > 0
                ? 'Try adjusting your search or filters'
                : 'Get started by creating your first course'
              }
            </p>
            {!searchQuery && Object.keys(filters).length === 0 && (
              <Link
                href="/admin/courses/new"
                className="mt-4 inline-flex items-center px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700"
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Course
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}