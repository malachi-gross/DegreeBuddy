'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { X, CheckCircle, ExternalLink } from 'lucide-react';
import type { CourseFormData, GenEdFulfillment } from '../../../../../types/admin';
import type { AutofillData } from './AutofillButton';
import { useClickOutside } from '../../../../../lib/useClickOutside';

interface AutofillPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  autofillData: AutofillData;
  currentFormData: CourseFormData;
  onApplyChanges: (changes: Partial<CourseFormData>) => void;
}

interface FieldComparison {
  field: keyof CourseFormData;
  label: string;
  current: unknown;
  autofilled: unknown;
  different: boolean;
  apply: boolean;
}

const AutofillPreviewModal: React.FC<AutofillPreviewModalProps> = ({
  isOpen,
  onClose,
  autofillData,
  currentFormData,
  onApplyChanges
}) => {
  const [selectedFields, setSelectedFields] = useState<Set<keyof CourseFormData>>(new Set());

  const { courseData } = autofillData;

  // Handle clicking outside the modal to close it
  const modalRef = useClickOutside<HTMLDivElement>(onClose, isOpen);

  // Memoize field comparisons to prevent useEffect dependencies from changing on every render
  const fieldComparisons: FieldComparison[] = useMemo(() => [
    {
      field: 'courseName',
      label: 'Course Name',
      current: currentFormData.courseName,
      autofilled: courseData.courseName,
      different: currentFormData.courseName !== courseData.courseName,
      apply: courseData.courseName.trim() !== ''
    },
    {
      field: 'courseDescription',
      label: 'Course Description',
      current: currentFormData.courseDescription,
      autofilled: courseData.courseDescription,
      different: currentFormData.courseDescription !== courseData.courseDescription,
      apply: courseData.courseDescription.trim() !== ''
    },
    {
      field: 'credits',
      label: 'Credits',
      current: currentFormData.credits,
      autofilled: courseData.credits,
      different: currentFormData.credits !== courseData.credits,
      apply: courseData.credits > 0
    },
    {
      field: 'gradingStatus',
      label: 'Grading Status',
      current: currentFormData.gradingStatus,
      autofilled: courseData.gradingStatus,
      different: currentFormData.gradingStatus !== courseData.gradingStatus,
      apply: true
    },
    {
      field: 'genEdFulfillments',
      label: 'General Education',
      current: currentFormData.genEdFulfillments,
      autofilled: courseData.genEdFulfillments,
      different: JSON.stringify(currentFormData.genEdFulfillments.sort()) !== JSON.stringify(courseData.genEdFulfillments.sort()),
      apply: courseData.genEdFulfillments.length > 0
    },
  ], [currentFormData, courseData]);

  // Initialize selected fields with applicable changes when modal opens
  useEffect(() => {
    if (isOpen) {
      const applicableFields = fieldComparisons
        .filter(comp => comp.apply && comp.different)
        .map(comp => comp.field);
      setSelectedFields(new Set(applicableFields));
    }
  }, [isOpen, fieldComparisons]);

  const handleFieldToggle = (field: keyof CourseFormData) => {
    const newSelected = new Set(selectedFields);
    if (newSelected.has(field)) {
      newSelected.delete(field);
    } else {
      newSelected.add(field);
    }
    setSelectedFields(newSelected);
  };

  const handleApplyChanges = () => {
    const changes: Partial<CourseFormData> = {};

    selectedFields.forEach(field => {
      const comparison = fieldComparisons.find(comp => comp.field === field);
      if (comparison && comparison.apply) {
        (changes as Record<string, unknown>)[field] = comparison.autofilled;
      }
    });

    onApplyChanges(changes);
    onClose();
  };

  const selectedCount = selectedFields.size;
  const applicableCount = fieldComparisons.filter(comp => comp.apply && comp.different).length;

  // Early return after all hooks
  if (!isOpen) return null;

  const renderFieldValue = (value: unknown, field: keyof CourseFormData) => {
    if (field === 'genEdFulfillments') {
      const fulfillments = value as GenEdFulfillment[];
      if (!fulfillments || fulfillments.length === 0) {
        return <span className="text-gray-600 italic">No general education fulfillments</span>;
      }
      return (
        <div className="flex flex-wrap gap-2">
          {fulfillments.map((fulfillment) => (
            <span
              key={fulfillment}
              className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-900 border border-blue-200"
            >
              {fulfillment}
            </span>
          ))}
        </div>
      );
    }

    if (typeof value === 'string' && value.length > 100) {
      return (
        <div className="max-h-32 overflow-y-auto">
          <p className="text-sm whitespace-pre-wrap text-gray-900 leading-relaxed">{value}</p>
        </div>
      );
    }

    return <span className="text-sm text-gray-900 font-medium">{String(value)}</span>;
  };

  return (
    <div className="fixed inset-0 backdrop-blur-sm flex items-center justify-center z-50 p-4 pointer-events-none">
      <div
        ref={modalRef}
        className="bg-white rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden border border-gray-400 ring-1 ring-black ring-opacity-5 pointer-events-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-purple-50">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">
              Review Autofilled Course Data
            </h2>
            <p className="text-sm text-gray-700 mt-2 font-medium">
              Course: <span className="text-blue-700">{courseData.department} {courseData.courseNumber}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`https://catalog.unc.edu/search/?P=${courseData.department}+${courseData.courseNumber}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-blue-700 hover:text-blue-900 bg-white px-3 py-2 rounded-lg border border-blue-200 hover:bg-blue-50 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              View in catalog
            </a>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 hover:bg-gray-100 p-2 rounded-lg transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(90vh-200px)]">
          {/* Status indicators */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-md">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <div>
                <div className="font-medium text-green-800">Course data fetched</div>
                <div className="text-sm text-green-600">Found in UNC catalog</div>
              </div>
            </div>
          </div>


          {/* Field comparisons */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium text-gray-900">Select fields to update</h3>
              <div className="text-sm text-gray-600">
                {selectedCount} of {applicableCount} changes selected
              </div>
            </div>

            {fieldComparisons.map((comparison) => (
              <div
                key={comparison.field}
                className={`border rounded-xl p-6 transition-all ${comparison.different && comparison.apply
                    ? 'border-blue-300 bg-blue-50 shadow-md'
                    : comparison.different
                      ? 'border-amber-300 bg-amber-50 shadow-sm'
                      : 'border-gray-200 bg-gray-50'
                  }`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id={comparison.field}
                      checked={selectedFields.has(comparison.field)}
                      onChange={() => handleFieldToggle(comparison.field)}
                      disabled={!comparison.apply || !comparison.different}
                      className="w-5 h-5 text-blue-600 bg-white border-2 border-gray-300 rounded-md focus:ring-blue-500 focus:ring-2 focus:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                    <label
                      htmlFor={comparison.field}
                      className="font-medium text-gray-900 cursor-pointer"
                    >
                      {comparison.label}
                    </label>
                  </div>
                  <div className="flex gap-2">
                    {comparison.different && (
                      <span className="text-xs px-3 py-1 bg-blue-100 text-blue-800 rounded-full font-medium border border-blue-200">
                        ✓ Changed
                      </span>
                    )}
                    {!comparison.apply && (
                      <span className="text-xs px-3 py-1 bg-gray-100 text-gray-600 rounded-full font-medium border border-gray-200">
                        Not applicable
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs font-medium text-gray-700 mb-2">Current</div>
                    <div className="p-4 bg-gray-50 border border-gray-300 rounded-lg min-h-[80px] flex items-start">
                      <div className="text-gray-900 w-full">
                        {renderFieldValue(comparison.current, comparison.field)}
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-gray-700 mb-2">Autofilled</div>
                    <div className="p-4 bg-green-50 border border-green-300 rounded-lg min-h-[80px] flex items-start">
                      <div className="text-gray-900 w-full">
                        {renderFieldValue(comparison.autofilled, comparison.field)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-6 border-t border-gray-200 bg-gray-50">
          <div className="text-sm">
            {selectedCount > 0 ? (
              <span className="text-green-700 font-medium">
                ✓ {selectedCount} field(s) will be updated
              </span>
            ) : (
              <span className="text-gray-600">
                No changes selected
              </span>
            )}
          </div>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-6 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 hover:border-gray-400 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleApplyChanges}
              disabled={selectedCount === 0}
              className="px-6 py-2 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-blue-700 border border-transparent rounded-lg hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
            >
              Apply Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AutofillPreviewModal;