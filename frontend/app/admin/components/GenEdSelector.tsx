'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { GenEdFulfillment, GenEdCategory } from '../../../types/admin';
import { genEdApi } from '../../../lib/api';
import { X, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';

interface GenEdSelectorProps {
  selectedFulfillments: GenEdFulfillment[];
  onChange: (fulfillments: GenEdFulfillment[]) => void;
  error?: string;
}

export default function GenEdSelector({ selectedFulfillments, onChange, error }: GenEdSelectorProps) {
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set(['First-Year Foundations', 'Focus Capacities'])
  );

  // Fetch gen ed categories from API
  const { data: categoriesResponse, isLoading, error: apiError } = useQuery({
    queryKey: ['gen-ed-categories-grouped'],
    queryFn: () => genEdApi.getCategoriesGrouped(),
  });

  // Transform API data to match the original structure
  const groupedGenEdOptions = useMemo(() => {
    if (!categoriesResponse?.groups) return {};

    const grouped: Record<string, Array<{ value: string; label: string; category: string }>> = {};

    categoriesResponse.groups.forEach(group => {
      grouped[group.category_group] = group.categories
        .filter(cat => cat.is_active)
        .sort((a, b) => a.category_code.localeCompare(b.category_code))
        .map(category => ({
          value: category.category_code,
          label: category.category_name,
          category: category.category_group,
        }));
    });

    return grouped;
  }, [categoriesResponse]);

  // Get helper function for gen ed label
  const getGenEdLabel = (value: string): string => {
    for (const groupOptions of Object.values(groupedGenEdOptions)) {
      const option = groupOptions.find(opt => opt.value === value);
      if (option) return option.label;
    }
    return value;
  };

  const toggleCategory = (category: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(category)) {
      newExpanded.delete(category);
    } else {
      newExpanded.add(category);
    }
    setExpandedCategories(newExpanded);
  };

  const handleToggleFulfillment = (fulfillment: GenEdFulfillment) => {
    const newSelection = selectedFulfillments.includes(fulfillment)
      ? selectedFulfillments.filter(item => item !== fulfillment)
      : [...selectedFulfillments, fulfillment];

    onChange(newSelection);
  };

  const removeFulfillment = (fulfillment: GenEdFulfillment) => {
    onChange(selectedFulfillments.filter(item => item !== fulfillment));
  };

  const getCategoryColors = (group: string) => {
    const colors = {
      'First-Year Foundations': 'bg-blue-50 border-blue-200',
      'Focus Capacities': 'bg-green-50 border-green-200',
      'Reflection and Integration': 'bg-purple-50 border-purple-200',
      'Additional Requirements': 'bg-orange-50 border-orange-200'
    };
    return colors[group as keyof typeof colors] || 'bg-gray-50 border-gray-200';
  };

  const getCheckboxColors = (group: string) => {
    const colors = {
      'First-Year Foundations': 'text-blue-600 focus:ring-blue-500',
      'Focus Capacities': 'text-green-600 focus:ring-green-500',
      'Reflection and Integration': 'text-purple-600 focus:ring-purple-500',
      'Additional Requirements': 'text-orange-600 focus:ring-orange-500'
    };
    return colors[group as keyof typeof colors] || 'text-gray-700 focus:ring-gray-500';
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium text-gray-900">General Education Fulfillments</h3>
          <div className="h-4 w-16 bg-gray-200 animate-pulse rounded"></div>
        </div>
        <div className="space-y-3">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-16 bg-gray-200 animate-pulse rounded-lg"></div>
          ))}
        </div>
      </div>
    );
  }

  // Error state
  if (apiError) {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-medium text-gray-900">General Education Fulfillments</h3>
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-600" />
          <div>
            <h4 className="font-medium text-red-800">Failed to load gen ed categories</h4>
            <p className="text-sm text-red-600">
              {apiError instanceof Error ? apiError.message : 'An unexpected error occurred'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-medium text-gray-900">General Education Fulfillments</h3>
        <span className="text-sm text-gray-700">
          {selectedFulfillments.length} selected
        </span>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </div>
      )}

      {/* Selected Fulfillments Display */}
      {selectedFulfillments.length > 0 && (
        <div className="bg-gray-50 rounded-lg p-4">
          <h4 className="text-sm font-medium text-gray-700 mb-3">Selected Fulfillments:</h4>
          <div className="flex flex-wrap gap-2">
            {selectedFulfillments.map((fulfillment) => (
              <span
                key={fulfillment}
                className="inline-flex items-center px-3 py-1 rounded-full text-sm bg-blue-100 text-blue-800"
              >
                {fulfillment}
                <button
                  type="button"
                  onClick={() => removeFulfillment(fulfillment)}
                  className="ml-2 inline-flex items-center justify-center w-4 h-4 text-blue-600 hover:text-blue-800"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Category Sections */}
      <div className="space-y-3">
        {Object.entries(groupedGenEdOptions).map(([category, options]) => {
          const isExpanded = expandedCategories.has(category);

          return (
            <div
              key={category}
              className={`border rounded-lg ${getCategoryColors(category)}`}
            >
              <button
                type="button"
                onClick={() => toggleCategory(category)}
                className="w-full flex items-center justify-between p-4 text-left"
              >
                <div>
                  <h4 className="font-medium text-gray-900">{category}</h4>
                  <p className="text-sm text-gray-700">
                    {options.length} options, {selectedFulfillments.filter(f =>
                      options.some(opt => opt.value === f)
                    ).length} selected
                  </p>
                </div>
                {isExpanded ? (
                  <ChevronUp className="w-5 h-5 text-gray-700" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-gray-700" />
                )}
              </button>

              {isExpanded && (
                <div className="px-4 pb-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {options.map((option) => (
                      <label
                        key={option.value}
                        className="flex items-start space-x-3 cursor-pointer p-3 rounded-md hover:bg-white hover:bg-opacity-50 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={selectedFulfillments.includes(option.value as GenEdFulfillment)}
                          onChange={() => handleToggleFulfillment(option.value as GenEdFulfillment)}
                          className={`mt-0.5 h-4 w-4 rounded border-gray-300 ${getCheckboxColors(category)}`}
                        />
                        <div className="flex-1">
                          <div className="text-sm font-medium text-gray-900">
                            {option.value}
                          </div>
                          <div className="text-xs text-gray-700">
                            {option.label}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setExpandedCategories(new Set(Object.keys(groupedGenEdOptions)))}
          className="text-xs px-3 py-1 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200"
        >
          Expand All
        </button>
        <button
          type="button"
          onClick={() => setExpandedCategories(new Set())}
          className="text-xs px-3 py-1 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200"
        >
          Collapse All
        </button>
        {selectedFulfillments.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-xs px-3 py-1 bg-red-100 text-red-700 rounded-md hover:bg-red-200"
          >
            Clear All
          </button>
        )}
      </div>
    </div>
  );
}