'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminAnalyticsApi } from '../../../lib/admin-api';
import {
  BarChart3,
  TrendingUp,
  Building2,
  GraduationCap,
  BookOpen,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface DepartmentComparison {
  department_code: string;
  catalog_count: number;
  pathfinder_count: number;
  percentage: number;
}

interface CatalogTransferStats {
  departments: {
    catalog_total: number;
    pathfinder_total: number;
    percentage: number;
    missing: number;
  };
  programs: {
    catalog_total: number;
    catalog_majors: number;
    catalog_minors: number;
    pathfinder_total: number;
    pathfinder_majors: number;
    pathfinder_minors: number;
    percentage: number;
    missing: number;
  };
  courses: {
    catalog_total: number;
    pathfinder_total: number;
    percentage: number;
    missing: number;
  };
  courses_by_department: DepartmentComparison[];
  last_updated: string;
}

export default function AnalyticsPage() {
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState<'department' | 'percentage' | 'catalog_count'>('department');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const itemsPerPage = 20;

  const { data: stats, isLoading, error, refetch, isFetching } = useQuery<CatalogTransferStats>({
    queryKey: ['catalog-transfer-stats'],
    queryFn: adminAnalyticsApi.getCatalogTransferStats,
    staleTime: 1000 * 60 * 60, // 1 hour
    refetchOnWindowFocus: false,
  });

  const getProgressColor = (percentage: number) => {
    if (percentage >= 80) return 'bg-green-500';
    if (percentage >= 50) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const getProgressTextColor = (percentage: number) => {
    if (percentage >= 80) return 'text-green-700';
    if (percentage >= 50) return 'text-yellow-700';
    return 'text-red-700';
  };

  // Sort departments
  const sortedDepartments = stats?.courses_by_department ? [...stats.courses_by_department].sort((a, b) => {
    let comparison = 0;

    switch (sortBy) {
      case 'department':
        comparison = a.department_code.localeCompare(b.department_code);
        break;
      case 'percentage':
        comparison = a.percentage - b.percentage;
        break;
      case 'catalog_count':
        comparison = a.catalog_count - b.catalog_count;
        break;
    }

    return sortOrder === 'asc' ? comparison : -comparison;
  }) : [];

  // Pagination calculations
  const totalItems = sortedDepartments.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedDepartments = sortedDepartments.slice(startIndex, endIndex);

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  const goToPrevPage = () => {
    setCurrentPage(prev => Math.max(1, prev - 1));
  };

  const goToNextPage = () => {
    setCurrentPage(prev => Math.min(totalPages, prev + 1));
  };

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6">
          <div className="flex items-center">
            <AlertCircle className="w-6 h-6 text-red-500 mr-3" />
            <div>
              <h3 className="text-lg font-medium text-red-800">Error Loading Analytics</h3>
              <p className="text-red-600 mt-1">
                {error instanceof Error ? error.message : 'Failed to load catalog transfer statistics'}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Catalog Transfer Analytics</h1>
            <p className="text-gray-700">
              Track the progress of transferring UNC catalog data to Pathfinder
            </p>
          </div>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="ml-3 text-gray-700">Loading analytics data...</p>
        </div>
      ) : stats ? (
        <>
          {/* Last Updated */}
          <div className="mb-6 flex items-center text-sm text-gray-700">
            <Clock className="w-4 h-4 mr-2" />
            Last updated: {new Date(stats.last_updated).toLocaleString()}
          </div>

          {/* Main Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            {/* Departments Card */}
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <div className="flex items-center mb-4">
                <div className="bg-purple-100 p-3 rounded-lg">
                  <Building2 className="w-6 h-6 text-purple-600" />
                </div>
                <div className="ml-4">
                  <h3 className="text-lg font-semibold text-gray-900">Departments</h3>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-2xl font-bold text-gray-900">
                    {stats.departments.pathfinder_total} / {stats.departments.catalog_total}
                  </span>
                  <span className={`text-lg font-semibold ${getProgressTextColor(stats.departments.percentage)}`}>
                    {stats.departments.percentage}%
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${getProgressColor(stats.departments.percentage)}`}
                    style={{ width: `${Math.min(stats.departments.percentage, 100)}%` }}
                  />
                </div>
                <p className="text-sm text-gray-700">
                  {stats.departments.missing} departments remaining
                </p>
              </div>
            </div>

            {/* Programs Card */}
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <div className="flex items-center mb-4">
                <div className="bg-green-100 p-3 rounded-lg">
                  <GraduationCap className="w-6 h-6 text-green-600" />
                </div>
                <div className="ml-4">
                  <h3 className="text-lg font-semibold text-gray-900">Programs</h3>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-2xl font-bold text-gray-900">
                    {stats.programs.pathfinder_total} / {stats.programs.catalog_total}
                  </span>
                  <span className={`text-lg font-semibold ${getProgressTextColor(stats.programs.percentage)}`}>
                    {stats.programs.percentage}%
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${getProgressColor(stats.programs.percentage)}`}
                    style={{ width: `${Math.min(stats.programs.percentage, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-sm text-gray-700">
                  <span>Majors: {stats.programs.pathfinder_majors} / {stats.programs.catalog_majors}</span>
                  <span>Minors: {stats.programs.pathfinder_minors} / {stats.programs.catalog_minors}</span>
                </div>
              </div>
            </div>

            {/* Courses Card */}
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <div className="flex items-center mb-4">
                <div className="bg-blue-100 p-3 rounded-lg">
                  <BookOpen className="w-6 h-6 text-blue-600" />
                </div>
                <div className="ml-4">
                  <h3 className="text-lg font-semibold text-gray-900">Courses</h3>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-2xl font-bold text-gray-900">
                    {stats.courses.pathfinder_total} / {stats.courses.catalog_total}
                  </span>
                  <span className={`text-lg font-semibold ${getProgressTextColor(stats.courses.percentage)}`}>
                    {stats.courses.percentage}%
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${getProgressColor(stats.courses.percentage)}`}
                    style={{ width: `${Math.min(stats.courses.percentage, 100)}%` }}
                  />
                </div>
                <p className="text-sm text-gray-700">
                  {stats.courses.missing} courses remaining
                </p>
              </div>
            </div>
          </div>

          {/* Courses by Department Table */}
          <div className="bg-white rounded-lg border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center">
                <BarChart3 className="w-5 h-5 mr-2" />
                Courses by Department
              </h2>
              <div className="flex items-center space-x-4">
                <select
                  value={`${sortBy}-${sortOrder}`}
                  onChange={(e) => {
                    const [field, order] = e.target.value.split('-');
                    setSortBy(field as 'department' | 'percentage' | 'catalog_count');
                    setSortOrder(order as 'asc' | 'desc');
                    setCurrentPage(1); // Reset to first page when sorting changes
                  }}
                  className="text-sm border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
                >
                  <option value="department-asc">Department A-Z</option>
                  <option value="department-desc">Department Z-A</option>
                  <option value="percentage-desc">Completion % (High to Low)</option>
                  <option value="percentage-asc">Completion % (Low to High)</option>
                  <option value="catalog_count-desc">Catalog Courses (High to Low)</option>
                  <option value="catalog_count-asc">Catalog Courses (Low to High)</option>
                </select>
                <span className="text-sm text-gray-700">
                  Showing {startIndex + 1}-{Math.min(endIndex, totalItems)} of {totalItems}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Department
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Catalog
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Pathfinder
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Progress
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {paginatedDepartments.length > 0 ? (
                    paginatedDepartments.map((dept) => (
                      <tr key={dept.department_code} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-sm font-medium text-gray-900">
                            {dept.department_code}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-sm text-gray-900">
                            {dept.catalog_count}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-sm text-gray-900">
                            {dept.pathfinder_count}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <div className="w-24 bg-gray-200 rounded-full h-2">
                              <div
                                className={`h-2 rounded-full ${getProgressColor(dept.percentage)}`}
                                style={{ width: `${Math.min(dept.percentage, 100)}%` }}
                              />
                            </div>
                            <span className={`text-sm font-medium ${getProgressTextColor(dept.percentage)}`}>
                              {dept.percentage.toFixed(0)}%
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {dept.percentage === 100 ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                              <CheckCircle2 className="w-3 h-3 mr-1" />
                              Complete
                            </span>
                          ) : dept.percentage >= 50 ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                              <TrendingUp className="w-3 h-3 mr-1" />
                              In Progress
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                              <AlertCircle className="w-3 h-3 mr-1" />
                              Started
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center">
                        <p className="text-gray-700">No department data available</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200">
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
          </div>

          {/* Note about data collection */}
          <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex">
              <AlertCircle className="w-5 h-5 text-blue-600 mr-3 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-blue-800">
                <p className="font-medium mb-1">About this data:</p>
                <ul className="list-disc list-inside space-y-1">
                  <li>Department data is scraped from the UNC course catalog</li>
                  <li>Program data includes both majors and minors from undergraduate programs</li>
                  <li>Course counts are scraped from all department pages in the catalog</li>
                  <li>Data is cached for 1 hour to reduce server load</li>
                  <li>Initial load may take a minute while scraping all departments</li>
                </ul>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
