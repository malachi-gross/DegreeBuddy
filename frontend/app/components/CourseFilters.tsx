'use client';

import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Filter, X, ChevronDown } from 'lucide-react';
import { GEN_ED_OPTIONS, COMMON_CREDIT_VALUES } from '@/lib/constants/admin';
import { departmentApi } from '@/lib/api';

export interface CourseFilterOptions {
  department?: string;
  level?: number;
  genEd?: string[];
  credits?: number;
  gradingStatus?: 'Letter Grade' | 'Pass/Fail';
  noRequisites?: boolean;
}

interface CourseFiltersProps {
  filters: CourseFilterOptions;
  onFiltersChange: (filters: CourseFilterOptions) => void;
  className?: string;
  showToggle?: boolean;
}

export function CourseFilters({
  filters,
  onFiltersChange,
  className = "",
  showToggle = true
}: CourseFiltersProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isGenEdDropdownOpen, setIsGenEdDropdownOpen] = useState(false);
  const genEdDropdownRef = useRef<HTMLDivElement>(null);

  // Fetch departments
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getPublicDepartments(),
  });

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (genEdDropdownRef.current && !genEdDropdownRef.current.contains(event.target as Node)) {
        setIsGenEdDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const updateFilter = (key: keyof CourseFilterOptions, value: string | number | boolean | string[] | undefined) => {
    onFiltersChange({
      ...filters,
      [key]: value === '' ? undefined : value
    });
  };

  const clearFilters = () => {
    onFiltersChange({});
  };

  const hasActiveFilters = Object.values(filters).some(value => {
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    if (typeof value === 'boolean') {
      return value === true; // Only true boolean values count as active filters
    }
    return value !== undefined && value !== '';
  });

  const filterContent = (
    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
      {/* Department Filter */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Department
        </label>
        <select
          value={filters.department || ''}
          onChange={(e) => updateFilter('department', e.target.value)}
          className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
        >
          <option value="">All Departments</option>
          {departments.map(dept => (
            <option key={dept.code} value={dept.code}>{dept.code}</option>
          ))}
        </select>
      </div>

      {/* Level Filter */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Level
        </label>
        <select
          value={filters.level || ''}
          onChange={(e) => updateFilter('level', e.target.value ? Number(e.target.value) : undefined)}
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

      {/* Gen Ed Filter */}
      <div className="relative" ref={genEdDropdownRef}>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Gen Ed
        </label>
        <select
          value={filters.genEd && filters.genEd.length > 0 ? 'selected' : ''}
          onChange={() => {}} // Prevent default behavior
          className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm cursor-pointer"
          onMouseDown={(e) => {
            e.preventDefault(); // Prevent default select dropdown
            setIsGenEdDropdownOpen(!isGenEdDropdownOpen);
          }}
          onKeyDown={(e) => {
            e.preventDefault(); // Prevent keyboard navigation
          }}
        >
          <option value="">
            {filters.genEd && filters.genEd.length > 0
              ? `${filters.genEd.length} selected`
              : 'Any Gen Ed'
            }
          </option>
        </select>

        {isGenEdDropdownOpen && (
          <div className="absolute z-10 mt-1 w-full bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-auto">
            {GEN_ED_OPTIONS.map(option => (
              <label
                key={option.value}
                className="flex items-center px-3 py-2 hover:bg-gray-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={filters.genEd?.includes(option.value) || false}
                  onChange={(e) => {
                    const currentGenEd = filters.genEd || [];
                    const newGenEd = e.target.checked
                      ? [...currentGenEd, option.value]
                      : currentGenEd.filter(v => v !== option.value);
                    updateFilter('genEd', newGenEd.length > 0 ? newGenEd : undefined);
                  }}
                  className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 mr-3"
                />
                <span className="text-sm text-gray-700">{option.value}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Credits Filter */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Credits
        </label>
        <select
          value={filters.credits || ''}
          onChange={(e) => updateFilter('credits', e.target.value ? Number(e.target.value) : undefined)}
          className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
        >
          <option value="">Any Credits</option>
          {COMMON_CREDIT_VALUES.map(credit => (
            <option key={credit} value={credit}>{credit} Credit{credit !== 1 ? 's' : ''}</option>
          ))}
        </select>
      </div>

      {/* Grading Status Filter */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Grading
        </label>
        <select
          value={filters.gradingStatus || ''}
          onChange={(e) => updateFilter('gradingStatus', e.target.value)}
          className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
        >
          <option value="">Any Grading</option>
          <option value="Letter Grade">Letter Grade</option>
          <option value="Pass/Fail">Pass/Fail</option>
        </select>
      </div>

      {/* No Requisites Filter */}
      <div className="flex items-end">
        <label className="flex items-center space-x-2">
          <input
            type="checkbox"
            checked={filters.noRequisites || false}
            onChange={(e) => updateFilter('noRequisites', e.target.checked)}
            className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
          />
          <span className="text-sm text-gray-700">No Prerequisites</span>
        </label>
      </div>
    </div>
  );

  if (!showToggle) {
    return (
      <div className={className}>
        {filterContent}
        {hasActiveFilters && (
          <div className="mt-4 flex justify-end">
            <button
              onClick={clearFilters}
              className="inline-flex items-center px-3 py-2 text-sm text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
            >
              <X className="w-4 h-4 mr-1" />
              Clear Filters
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className={`flex items-center px-4 py-2 text-sm border rounded-md transition-colors ${
            isExpanded || hasActiveFilters
              ? 'bg-blue-50 text-blue-700 border-blue-300'
              : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
          }`}
        >
          <Filter className="w-4 h-4 mr-2" />
          Filters
          {hasActiveFilters && (
            <span className="ml-2 px-2 py-0.5 text-xs bg-blue-100 text-blue-800 rounded-full">
              {Object.values(filters).filter(v => {
                if (Array.isArray(v)) return v.length > 0;
                if (typeof v === 'boolean') return v === true;
                return v !== undefined && v !== '';
              }).length}
            </span>
          )}
        </button>

        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="inline-flex items-center px-3 py-2 text-sm text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
          >
            <X className="w-4 h-4 mr-1" />
            Clear All
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="border rounded-lg p-4 bg-gray-50">
          {filterContent}
        </div>
      )}
    </div>
  );
}