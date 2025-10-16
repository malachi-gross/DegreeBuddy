'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import type { CourseFormData } from '../../../../types/admin';
import { COMMON_CREDIT_VALUES } from '../../../../lib/constants/admin';
import { courseFormSchema, validateCourseForm } from '../../../../lib/validation/course';
import { requisiteTreeToText } from '../../../../lib/utils/requisites';
import { formatGenEdFulfillments, getGenEdBadgeClasses } from '../../../../lib/utils/genEdFormatting';
import RequisiteTreeDisplay from '../../../components/RequisiteTreeDisplay';
import { adminCourseApi } from '../../../../lib/admin-api';
import GenEdSelector from '../../components/GenEdSelector';
import RequisiteBuilder from '../../components/RequisiteBuilder';
import DepartmentAutocomplete from '../../components/DepartmentAutocomplete';
import AutofillButton, { type AutofillData } from './components/AutofillButton';
import AutofillPreviewModal from './components/AutofillPreviewModal';
import { Save, ArrowLeft, Eye, AlertCircle } from 'lucide-react';

const formatRequisiteType = (type: string): string => {
  switch (type) {
    case 'prerequisite':
      return 'Prerequisite';
    case 'corequisite':
      return 'Corequisite';
    case 'pre_or_corequisite':
      return 'Pre or Corequisite';
    default:
      return type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ');
  }
};

export default function NewCoursePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autofillData, setAutofillData] = useState<AutofillData | null>(null);
  const [showAutofillModal, setShowAutofillModal] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createSameAsCourse, setCreateSameAsCourse] = useState(false);
  const [sameAsDepartment, setSameAsDepartment] = useState('');
  const [sameAsCourseNumber, setSameAsCourseNumber] = useState('');
  const [isRepeatableForCredit, setIsRepeatableForCredit] = useState(false);
  const [isUnlimitedRepeat, setIsUnlimitedRepeat] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isValid, isDirty }
  } = useForm<CourseFormData>({
    resolver: zodResolver(courseFormSchema) as any,
    defaultValues: {
      department: '',
      courseNumber: '',
      courseName: '',
      courseDescription: '',
      credits: 3,
      gradingStatus: 'Letter Grade',
      genEdFulfillments: [],
      requisites: [],
      sameAsCourseId: undefined,
      repeatCreditLimit: null,
    },
    mode: 'onChange'
  });

  const formData = watch();

  // Clear submit error when user starts typing in key fields
  const handleFieldChange = (field: 'department' | 'courseNumber') => {
    if (submitError) {
      setSubmitError(null);
    }
  };

  // Handle autofill data from UNC catalog
  const handleAutofillData = (data: AutofillData) => {
    setAutofillData(data);
    setShowAutofillModal(true);
  };

  // Apply selected autofill changes to the form
  const handleApplyAutofillChanges = (changes: Partial<CourseFormData>) => {
    Object.entries(changes).forEach(([key, value]) => {
      setValue(key as keyof CourseFormData, value, { shouldDirty: true, shouldValidate: true });
    });
    setShowAutofillModal(false);
    setAutofillData(null);
  };

  const onSubmit = async (data: CourseFormData) => {
    setIsSubmitting(true);
    setSubmitError(null); // Clear any previous errors
    try {
      // Validate the form data
      const validation = validateCourseForm(data);
      if (!validation.isValid) {
        console.error('Validation errors:', validation.errors);
        setIsSubmitting(false);
        return;
      }

      // If creating a "same as" course, create both courses
      if (createSameAsCourse && sameAsDepartment && sameAsCourseNumber) {
        const primaryCourseId = `${data.department} ${data.courseNumber}`;
        const sameAsCourseId = `${sameAsDepartment} ${sameAsCourseNumber}`;

        // Create the primary course first
        await adminCourseApi.create(data);
        console.log('Primary course created successfully:', data);

        // Check if the identical course already exists
        let sameAsCourseExists = false;
        try {
          await adminCourseApi.getById(sameAsCourseId);
          sameAsCourseExists = true;
          console.log('Same as course already exists:', sameAsCourseId);
        } catch (error) {
          console.log('Same as course does not exist, will create it');
        }

        if (sameAsCourseExists) {
          // Update the existing course to match
          await adminCourseApi.update(sameAsCourseId, {
            department: sameAsDepartment,
            courseNumber: sameAsCourseNumber,
            courseName: data.courseName,
            courseDescription: data.courseDescription,
            credits: data.credits,
            gradingStatus: data.gradingStatus,
            genEdFulfillments: data.genEdFulfillments,
            requisites: data.requisites,
            sameAsCourseId: primaryCourseId,
          });
          console.log('Existing same as course updated to match');
        } else {
          // Create the "same as" course with reference to primary
          const sameAsCourseData: CourseFormData = {
            department: sameAsDepartment,
            courseNumber: sameAsCourseNumber,
            courseName: data.courseName,
            courseDescription: data.courseDescription,
            credits: data.credits,
            gradingStatus: data.gradingStatus,
            genEdFulfillments: data.genEdFulfillments,
            requisites: data.requisites,
            sameAsCourseId: primaryCourseId,
          };

          await adminCourseApi.create(sameAsCourseData);
          console.log('Same as course created successfully:', sameAsCourseData);
        }

        // Now update the primary course to point back to the same as course
        await adminCourseApi.update(primaryCourseId, {
          ...data,
          sameAsCourseId: sameAsCourseId,
        });
        console.log('Primary course updated with same as reference');
      } else {
        // Call the API to create the course
        await adminCourseApi.create(data);
        console.log('Course created successfully:', data);
      }

      // Invalidate course-related queries to refresh the dashboard
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['admin-course-stats'] });

      // Redirect to course list
      router.push('/admin/courses');
    } catch (error) {
      console.error('Error creating course:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to create course';
      console.log('Setting submit error:', errorMessage);
      setSubmitError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const CoursePreview = () => (
    <div className="bg-white rounded-lg shadow-sm border p-6">
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            {formData.department && formData.courseNumber
              ? `${formData.department} ${formData.courseNumber}`
              : 'Course Code'}
          </h2>
          <h3 className="text-lg text-gray-700 mt-1">
            {formData.courseName || 'Course Name'}
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <span className="text-sm font-medium text-gray-700">Credits:</span>
            <div className="text-lg text-gray-900">{formData.credits}</div>
          </div>
          <div>
            <span className="text-sm font-medium text-gray-700">Grading:</span>
            <div className="text-lg text-gray-900">{formData.gradingStatus}</div>
          </div>
        </div>

        {formData.repeatCreditLimit !== null && formData.repeatCreditLimit !== undefined && (
          <div className="mt-4">
            <span className="text-sm font-medium text-gray-700">Repeatable for Credit:</span>
            <div className="text-lg text-gray-900">
              {formData.repeatCreditLimit === 0
                ? 'Unlimited'
                : `Up to ${formData.repeatCreditLimit} time${formData.repeatCreditLimit > 1 ? 's' : ''}`}
            </div>
          </div>
        )}

        <div>
          <span className="text-sm font-medium text-gray-700">Description:</span>
          <p className="mt-1 text-gray-900">
            {formData.courseDescription || 'No description provided'}
          </p>
        </div>

        {formData.genEdFulfillments && formData.genEdFulfillments.length > 0 && (
          <div>
            <span className="text-sm font-medium text-gray-700">General Education:</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {formatGenEdFulfillments(formData.genEdFulfillments).map((item, index) => (
                <span
                  key={index}
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getGenEdBadgeClasses(item.isFocusCapacity)}`}
                  title={item.isFocusCapacity && item.originalCodes.length > 1 ? `Can fulfill any one of: ${item.originalCodes.join(', ')}` : undefined}
                >
                  {item.text}
                </span>
              ))}
            </div>
          </div>
        )}

        {formData.requisites && formData.requisites.length > 0 && (
          <div>
            <span className="text-sm font-medium text-gray-700">Requisites:</span>
            <div className="mt-3 space-y-3">
              {formData.requisites.map((rule) => (
                <div key={rule.id} className="border border-gray-200 rounded-lg p-3">
                  <div className="flex items-center mb-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                      {formatRequisiteType(rule.requisiteType)}
                    </span>
                  </div>
                  <div className="bg-gray-50 rounded p-2">
                    <RequisiteTreeDisplay node={rule.expression} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => router.back()}
              className="flex items-center text-gray-700 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back
            </button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Create New Course</h1>
              <p className="text-gray-700 mt-1">
                Add a new course with prerequisites and general education fulfillments
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setIsPreviewMode(!isPreviewMode)}
              className={`flex items-center px-4 py-2 text-sm font-medium rounded-md border transition-colors ${isPreviewMode
                ? 'bg-blue-50 text-blue-700 border-blue-300'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                }`}
            >
              <Eye className="w-4 h-4 mr-2" />
              {isPreviewMode ? 'Edit Mode' : 'Preview'}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8">
        {/* Form */}
        {!isPreviewMode && (
          <div>
            <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-8">
              {/* Basic Information */}
              <div className="bg-white shadow rounded-lg p-6">
                <h2 className="text-lg font-medium text-gray-900 mb-6">Basic Information</h2>

                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <label htmlFor="department" className="block text-sm font-medium text-gray-700">
                      Department *
                    </label>
                    <div className="mt-1">
                      <Controller
                        name="department"
                        control={control}
                        render={({ field }) => (
                          <DepartmentAutocomplete
                            value={field.value}
                            onChange={(value) => {
                              field.onChange(value);
                              handleFieldChange('department');
                            }}
                            onBlur={field.onBlur}
                            error={errors.department?.message}
                            placeholder="e.g., COMP, MATH, HIST"
                          />
                        )}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="courseNumber" className="block text-sm font-medium text-gray-700">
                      Course Number *
                    </label>
                    <input
                      type="text"
                      id="courseNumber"
                      {...register('courseNumber', {
                        onChange: () => handleFieldChange('courseNumber')
                      })}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                      placeholder="e.g., 101, 250A, 490"
                    />
                    {errors.courseNumber && (
                      <p className="mt-1 text-sm text-red-600">{errors.courseNumber.message}</p>
                    )}

                    {/* Autofill Button */}
                    <div className="mt-3">
                      <AutofillButton
                        department={formData.department}
                        courseNumber={formData.courseNumber}
                        onAutofillData={handleAutofillData}
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="courseName" className="block text-sm font-medium text-gray-700">
                      Course Name *
                    </label>
                    <input
                      type="text"
                      id="courseName"
                      {...register('courseName')}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                      placeholder="e.g., Introduction to Computer Science"
                    />
                    {errors.courseName && (
                      <p className="mt-1 text-sm text-red-600">{errors.courseName.message}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="courseDescription" className="block text-sm font-medium text-gray-700">
                      Course Description *
                    </label>
                    <textarea
                      id="courseDescription"
                      rows={4}
                      {...register('courseDescription')}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                      placeholder="Detailed description of the course content, objectives, and learning outcomes..."
                    />
                    {errors.courseDescription && (
                      <p className="mt-1 text-sm text-red-600">{errors.courseDescription.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="credits" className="block text-sm font-medium text-gray-700">
                      Credits *
                    </label>
                    <select
                      id="credits"
                      {...register('credits', { valueAsNumber: true })}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                    >
                      {COMMON_CREDIT_VALUES.map(value => (
                        <option key={value} value={value}>{value}</option>
                      ))}
                    </select>
                    {errors.credits && (
                      <p className="mt-1 text-sm text-red-600">{errors.credits.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="gradingStatus" className="block text-sm font-medium text-gray-700">
                      Grading Status *
                    </label>
                    <select
                      id="gradingStatus"
                      {...register('gradingStatus')}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                    >
                      <option value="Letter Grade">Letter Grade</option>
                      <option value="Pass/Fail">Pass/Fail</option>
                    </select>
                    {errors.gradingStatus && (
                      <p className="mt-1 text-sm text-red-600">{errors.gradingStatus.message}</p>
                    )}
                  </div>
                </div>

                {/* Repeatable for Credit */}
                <div className="mt-6">
                  <div className="flex items-center mb-3">
                    <input
                      type="checkbox"
                      id="isRepeatableForCredit"
                      checked={isRepeatableForCredit}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsRepeatableForCredit(checked);
                        if (!checked) {
                          setIsUnlimitedRepeat(false);
                          setValue('repeatCreditLimit', null);
                        } else if (isUnlimitedRepeat) {
                          setValue('repeatCreditLimit', 0);
                        }
                      }}
                      className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                    />
                    <label htmlFor="isRepeatableForCredit" className="ml-2 text-sm font-medium text-gray-700">
                      Course is repeatable for credit
                    </label>
                  </div>

                  {isRepeatableForCredit && (
                    <div className="ml-6 p-4 bg-blue-50 rounded-lg space-y-3">
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id="isUnlimitedRepeat"
                          checked={isUnlimitedRepeat}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsUnlimitedRepeat(checked);
                            if (checked) {
                              setValue('repeatCreditLimit', 0);
                            } else {
                              setValue('repeatCreditLimit', 1);
                            }
                          }}
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                        />
                        <label htmlFor="isUnlimitedRepeat" className="ml-2 text-sm font-medium text-gray-700">
                          Can be repeated unlimited times
                        </label>
                      </div>

                      {!isUnlimitedRepeat && (
                        <div>
                          <label htmlFor="repeatCreditLimit" className="block text-sm font-medium text-gray-700 mb-2">
                            Maximum number of times course can be repeated
                          </label>
                          <input
                            type="number"
                            {...register('repeatCreditLimit', { valueAsNumber: true })}
                            min="1"
                            max="99"
                            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                            placeholder="e.g., 3"
                          />
                          {errors.repeatCreditLimit && (
                            <p className="mt-1 text-sm text-red-600">{errors.repeatCreditLimit.message}</p>
                          )}
                          <p className="mt-1 text-xs text-gray-500">
                            Enter how many times this course can be taken for credit
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Same As Course */}
              <div className="bg-white shadow rounded-lg p-6">
                <h2 className="text-lg font-medium text-gray-900 mb-4">Same As Course (Optional)</h2>
                <p className="text-sm text-gray-600 mb-4">
                  If this course is identical to another course, you can create both at once.
                  They will share the same description, requisites, and gen ed fulfillments.
                </p>

                <div className="flex items-center mb-4">
                  <input
                    type="checkbox"
                    id="createSameAsCourse"
                    checked={createSameAsCourse}
                    onChange={(e) => setCreateSameAsCourse(e.target.checked)}
                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                  />
                  <label htmlFor="createSameAsCourse" className="ml-2 text-sm font-medium text-gray-700">
                    Create identical course with different course code
                  </label>
                </div>

                {createSameAsCourse && (
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 mt-4 p-4 bg-blue-50 rounded-lg">
                    <div>
                      <label htmlFor="sameAsDepartment" className="block text-sm font-medium text-gray-700">
                        Same As Department *
                      </label>
                      <input
                        type="text"
                        id="sameAsDepartment"
                        value={sameAsDepartment}
                        onChange={(e) => setSameAsDepartment(e.target.value.toUpperCase())}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                        placeholder="e.g., MATH, STOR"
                      />
                    </div>

                    <div>
                      <label htmlFor="sameAsCourseNumber" className="block text-sm font-medium text-gray-700">
                        Same As Course Number *
                      </label>
                      <input
                        type="text"
                        id="sameAsCourseNumber"
                        value={sameAsCourseNumber}
                        onChange={(e) => setSameAsCourseNumber(e.target.value)}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                        placeholder="e.g., 535"
                      />
                    </div>

                    {sameAsDepartment && sameAsCourseNumber && (
                      <div className="sm:col-span-2 bg-white p-3 rounded border border-blue-200">
                        <p className="text-sm text-gray-700">
                          <strong>Will create:</strong> {formData.department} {formData.courseNumber} and {sameAsDepartment} {sameAsCourseNumber}
                          <br />
                          <span className="text-xs text-gray-500 mt-1 block">
                            Both courses will be identical and satisfy each other's prerequisites.
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* General Education Fulfillments */}
              <div className="bg-white shadow rounded-lg p-6">
                <Controller
                  name="genEdFulfillments"
                  control={control}
                  render={({ field }) => (
                    <GenEdSelector
                      selectedFulfillments={field.value}
                      onChange={field.onChange}
                      error={errors.genEdFulfillments?.message}
                    />
                  )}
                />
              </div>

              {/* Prerequisites */}
              <div className="bg-white shadow rounded-lg p-6">
                <Controller
                  name="requisites"
                  control={control}
                  render={({ field }) => (
                    <RequisiteBuilder
                      rules={field.value}
                      onChange={field.onChange}
                      error={errors.requisites?.message}
                    />
                  )}
                />
              </div>

              {/* Submit Error Display */}
              {submitError && (
                <div className="bg-red-50 border border-red-200 rounded-md p-4">
                  <div className="flex">
                    <AlertCircle className="h-5 w-5 text-red-400" />
                    <div className="ml-3">
                      <h3 className="text-sm font-medium text-red-800">
                        Error creating course
                      </h3>
                      <div className="mt-2 text-sm text-red-700">
                        {submitError}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Form Actions */}
              <div className="flex justify-between items-center pt-6 border-t border-gray-200">
                <div className="flex items-center text-sm text-gray-700">
                  {!isValid && Object.keys(errors).length > 0 && (
                    <div className="flex items-center text-red-600">
                      <AlertCircle className="w-4 h-4 mr-1" />
                      Please fix the errors above
                    </div>
                  )}
                  {isValid && isDirty && (
                    <div className="flex items-center text-green-600">
                      <div className="w-2 h-2 bg-green-500 rounded-full mr-2"></div>
                      All fields are valid
                    </div>
                  )}
                </div>

                <div className="flex space-x-3">
                  <button
                    type="button"
                    onClick={() => router.push('/admin/courses')}
                    disabled={isSubmitting}
                    className="inline-flex justify-center py-2 px-4 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!isValid || isSubmitting}
                    className="inline-flex justify-center py-2 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Creating...
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4 mr-2" />
                        Create Course
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* Preview Panel */}
        {isPreviewMode && (
          <div>
            <h3 className="text-lg font-medium text-gray-900 mb-4">Course Preview</h3>
            <CoursePreview />
          </div>
        )}
      </div>

      {/* Autofill Preview Modal */}
      {autofillData && (
        <AutofillPreviewModal
          isOpen={showAutofillModal}
          onClose={() => {
            setShowAutofillModal(false);
            setAutofillData(null);
          }}
          autofillData={autofillData}
          currentFormData={formData}
          onApplyChanges={handleApplyAutofillChanges}
        />
      )}
    </div>
  );
}