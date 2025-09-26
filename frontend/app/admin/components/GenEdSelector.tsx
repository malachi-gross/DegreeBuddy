'use client';

import { useState } from 'react';
import type { GenEdFulfillment, GenEdCategory } from '../../../types/admin';
import { GROUPED_GEN_ED_OPTIONS, getGenEdLabel } from '../../../lib/constants/admin';
import { X, ChevronDown, ChevronUp } from 'lucide-react';

interface GenEdSelectorProps {
  selectedFulfillments: GenEdFulfillment[];
  onChange: (fulfillments: GenEdFulfillment[]) => void;
  error?: string;
}

export default function GenEdSelector({ selectedFulfillments, onChange, error }: GenEdSelectorProps) {
  const [expandedCategories, setExpandedCategories] = useState<Set<GenEdCategory>>(
    new Set(['First-Year Foundations', 'Focus Capacities'])
  );

  const toggleCategory = (category: GenEdCategory) => {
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

  const categoryColors = {
    'First-Year Foundations': 'bg-blue-50 border-blue-200',
    'Focus Capacities': 'bg-green-50 border-green-200',
    'Reflection and Integration': 'bg-purple-50 border-purple-200',
    'Additional Requirements': 'bg-orange-50 border-orange-200'
  };

  const checkboxColors = {
    'First-Year Foundations': 'text-blue-600 focus:ring-blue-500',
    'Focus Capacities': 'text-green-600 focus:ring-green-500',
    'Reflection and Integration': 'text-purple-600 focus:ring-purple-500',
    'Additional Requirements': 'text-orange-600 focus:ring-orange-500'
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-medium text-gray-900">General Education Fulfillments</h3>
        <span className="text-sm text-gray-500">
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
        {Object.entries(GROUPED_GEN_ED_OPTIONS).map(([category, options]) => {
          const isExpanded = expandedCategories.has(category as GenEdCategory);
          const categoryKey = category as GenEdCategory;

          return (
            <div
              key={category}
              className={`border rounded-lg ${categoryColors[categoryKey]}`}
            >
              <button
                type="button"
                onClick={() => toggleCategory(categoryKey)}
                className="w-full flex items-center justify-between p-4 text-left"
              >
                <div>
                  <h4 className="font-medium text-gray-900">{category}</h4>
                  <p className="text-sm text-gray-600">
                    {options.length} options, {selectedFulfillments.filter(f =>
                      options.some(opt => opt.value === f)
                    ).length} selected
                  </p>
                </div>
                {isExpanded ? (
                  <ChevronUp className="w-5 h-5 text-gray-500" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-gray-500" />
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
                          checked={selectedFulfillments.includes(option.value)}
                          onChange={() => handleToggleFulfillment(option.value)}
                          className={`mt-0.5 h-4 w-4 rounded border-gray-300 ${checkboxColors[categoryKey]}`}
                        />
                        <div className="flex-1">
                          <div className="text-sm font-medium text-gray-900">
                            {option.value}
                          </div>
                          <div className="text-xs text-gray-600">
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
          onClick={() => setExpandedCategories(new Set(Object.keys(GROUPED_GEN_ED_OPTIONS) as GenEdCategory[]))}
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