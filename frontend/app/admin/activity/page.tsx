'use client';

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BookOpen,
  GraduationCap,
  Filter,
  Calendar,
  User,
  ChevronLeft,
  ChevronRight,
  RefreshCw
} from 'lucide-react';
import { adminActivityApi } from '../../../lib/admin-api';
import { AdminActivity, ActivityFilters, ActivityResourceType, ActivityActionType } from '../../../types/admin';

// Helper function to get activity display properties
function getActivityDisplay(activity: AdminActivity) {
  const baseClasses = "p-2 rounded-lg";

  switch (activity.resource_type) {
    case 'course':
      switch (activity.action_type) {
        case 'create':
          return {
            icon: BookOpen,
            iconColor: 'text-green-600',
            backgroundColor: 'bg-green-100',
            actionText: 'Created'
          };
        case 'update':
          return {
            icon: BookOpen,
            iconColor: 'text-blue-600',
            backgroundColor: 'bg-blue-100',
            actionText: 'Updated'
          };
        case 'delete':
          return {
            icon: BookOpen,
            iconColor: 'text-red-600',
            backgroundColor: 'bg-red-100',
            actionText: 'Deleted'
          };
        case 'activate':
          return {
            icon: BookOpen,
            iconColor: 'text-green-600',
            backgroundColor: 'bg-green-100',
            actionText: 'Activated'
          };
        case 'deactivate':
          return {
            icon: BookOpen,
            iconColor: 'text-yellow-600',
            backgroundColor: 'bg-yellow-100',
            actionText: 'Deactivated'
          };
        default:
          return {
            icon: BookOpen,
            iconColor: 'text-gray-600',
            backgroundColor: 'bg-gray-100',
            actionText: 'Modified'
          };
      }
    case 'program':
      switch (activity.action_type) {
        case 'create':
          return {
            icon: GraduationCap,
            iconColor: 'text-green-700',
            backgroundColor: 'bg-green-100',
            actionText: 'Created'
          };
        case 'update':
          return {
            icon: GraduationCap,
            iconColor: 'text-blue-700',
            backgroundColor: 'bg-blue-100',
            actionText: 'Updated'
          };
        case 'delete':
          return {
            icon: GraduationCap,
            iconColor: 'text-red-700',
            backgroundColor: 'bg-red-100',
            actionText: 'Deleted'
          };
        case 'activate':
          return {
            icon: GraduationCap,
            iconColor: 'text-green-700',
            backgroundColor: 'bg-green-100',
            actionText: 'Activated'
          };
        case 'deactivate':
          return {
            icon: GraduationCap,
            iconColor: 'text-yellow-700',
            backgroundColor: 'bg-yellow-100',
            actionText: 'Deactivated'
          };
        default:
          return {
            icon: GraduationCap,
            iconColor: 'text-gray-700',
            backgroundColor: 'bg-gray-100',
            actionText: 'Modified'
          };
      }
    default:
      return {
        icon: Activity,
        iconColor: 'text-gray-600',
        backgroundColor: 'bg-gray-100',
        actionText: 'Modified'
      };
  }
}

// Helper function to format relative time
function formatRelativeTime(dateString: string) {
  const date = new Date(dateString);

  if (isNaN(date.getTime())) {
    console.error('Invalid date string:', dateString);
    return 'Unknown time';
  }

  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));

  // Handle future dates (clock skew) or very recent activities
  if (diffInMs < 0 || diffInMinutes < 1) {
    return 'Just now';
  }

  if (diffInMinutes < 60) {
    return `${diffInMinutes} minute${diffInMinutes === 1 ? '' : 's'} ago`;
  }

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) {
    return `${diffInHours} hour${diffInHours === 1 ? '' : 's'} ago`;
  }

  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) {
    return `${diffInDays} day${diffInDays === 1 ? '' : 's'} ago`;
  }

  return date.toLocaleDateString();
}

export default function AdminActivityPage() {
  const [filters, setFilters] = useState<ActivityFilters>({
    limit: 20,
    offset: 0,
    days_back: 30
  });
  const [showFilters, setShowFilters] = useState(false);

  const { data: activityData, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-activities', filters],
    queryFn: () => adminActivityApi.getActivities(filters),
  });

  const activities = activityData?.activities || [];
  const total = activityData?.total || 0;
  const currentPage = Math.floor((filters.offset || 0) / (filters.limit || 20)) + 1;
  const totalPages = Math.ceil(total / (filters.limit || 20));

  const handleFilterChange = (key: keyof ActivityFilters, value: any) => {
    setFilters(prev => ({
      ...prev,
      [key]: value,
      offset: 0 // Reset to first page when filters change
    }));
  };

  const handlePageChange = (page: number) => {
    const newOffset = (page - 1) * (filters.limit || 20);
    setFilters(prev => ({ ...prev, offset: newOffset }));
  };

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6">
          <h2 className="text-lg font-semibold text-red-800 mb-2">Error Loading Activities</h2>
          <p className="text-red-600">Unable to load activity data. Please try again.</p>
          <button
            onClick={() => refetch()}
            className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Admin Activity</h1>
        <p className="mt-2 text-gray-600">
          Complete history of all administrative actions and changes
        </p>
      </div>

      {/* Filters */}
      <div className="mb-6">
        <button
          onClick={() => setShowFilters(!showFilters)}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
        >
          <Filter className="w-4 h-4" />
          Filters
          {(filters.resource_type || filters.action_type) && (
            <span className="ml-1 px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
              Active
            </span>
          )}
        </button>

        {showFilters && (
          <div className="mt-4 p-4 bg-white border border-gray-300 rounded-lg">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Resource Type
                </label>
                <select
                  value={filters.resource_type || ''}
                  onChange={(e) => handleFilterChange('resource_type', e.target.value || undefined)}
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Resources</option>
                  <option value="course">Courses</option>
                  <option value="program">Programs</option>
                  <option value="department">Departments</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Action Type
                </label>
                <select
                  value={filters.action_type || ''}
                  onChange={(e) => handleFilterChange('action_type', e.target.value || undefined)}
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Actions</option>
                  <option value="create">Create</option>
                  <option value="update">Update</option>
                  <option value="delete">Delete</option>
                  <option value="activate">Activate</option>
                  <option value="deactivate">Deactivate</option>
                  <option value="bulk_operation">Bulk Operations</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Time Period
                </label>
                <select
                  value={filters.days_back || 30}
                  onChange={(e) => handleFilterChange('days_back', parseInt(e.target.value))}
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={90}>Last 90 days</option>
                  <option value={365}>Last year</option>
                </select>
              </div>
            </div>

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setFilters({ limit: 20, offset: 0, days_back: 30 })}
                className="px-3 py-1 text-sm text-gray-600 hover:text-gray-800"
              >
                Clear Filters
              </button>
              <button
                onClick={() => refetch()}
                className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                Refresh
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results Summary */}
      <div className="mb-6 text-sm text-gray-600">
        Showing {activities.length} of {total} activities
        {filters.resource_type && ` for ${filters.resource_type}s`}
        {filters.action_type && ` (${filters.action_type} actions)`}
      </div>

      {/* Activity List */}
      <div className="bg-white shadow-sm border rounded-lg">
        {isLoading ? (
          <div className="p-8 text-center">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <p className="mt-2 text-gray-600">Loading activities...</p>
          </div>
        ) : activities.length === 0 ? (
          <div className="p-8 text-center">
            <Activity className="mx-auto h-12 w-12 text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No Activities Found</h3>
            <p className="text-gray-600">
              No activities match your current filters. Try adjusting your search criteria.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {activities.map((activity) => {
              const display = getActivityDisplay(activity);
              const Icon = display.icon;

              return (
                <div key={activity.id} className="p-6 hover:bg-gray-50">
                  <div className="flex items-start">
                    <div className={`${display.backgroundColor} p-2 rounded-lg mr-4`}>
                      <Icon className={`w-5 h-5 ${display.iconColor}`} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-gray-900">
                          {activity.description}
                        </p>
                        <p className="text-sm text-gray-500">
                          {formatRelativeTime(activity.created_at)}
                        </p>
                      </div>

                      <p className="text-sm text-gray-600 mt-1">
                        <span className="capitalize">{activity.resource_type}</span>: {activity.resource_name}
                      </p>

                      <div className="flex items-center mt-2 text-xs text-gray-500">
                        <User className="w-3 h-3 mr-1" />
                        {activity.user_name}
                        <Calendar className="w-3 h-3 ml-4 mr-1" />
                        {new Date(activity.created_at).toLocaleString()}
                      </div>

                      {activity.details && Object.keys(activity.details).length > 0 && (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-xs text-blue-600 hover:text-blue-800">
                            View Details
                          </summary>
                          <pre className="mt-2 p-3 bg-gray-100 rounded text-xs overflow-x-auto text-gray-500">
                            {JSON.stringify(activity.details, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between">
          <p className="text-sm text-gray-700">
            Page {currentPage} of {totalPages} ({total} total activities)
          </p>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Page numbers */}
            <div className="flex gap-1">
              {(() => {
                const maxPagesToShow = 5;
                const halfRange = Math.floor(maxPagesToShow / 2);

                // Calculate start and end page numbers
                let startPage = Math.max(1, currentPage - halfRange);
                const endPage = Math.min(totalPages, startPage + maxPagesToShow - 1);

                // Adjust startPage if we're near the end
                if (endPage - startPage + 1 < maxPagesToShow) {
                  startPage = Math.max(1, endPage - maxPagesToShow + 1);
                }

                // Generate consecutive page numbers
                const pageNumbers = [];
                for (let i = startPage; i <= endPage; i++) {
                  pageNumbers.push(i);
                }

                return pageNumbers.map((pageNum) => (
                  <button
                    key={pageNum}
                    onClick={() => handlePageChange(pageNum)}
                    className={`px-3 py-2 text-sm border rounded-lg ${pageNum === currentPage
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-gray-300 hover:bg-gray-50'
                      }`}
                  >
                    {pageNum}
                  </button>
                ));
              })()}
            </div>

            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="px-3 py-2 text-sm border border-gray-300 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}