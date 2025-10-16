'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { CourseFormData } from '../../../../../types/admin';
import { COMMON_CREDIT_VALUES } from '../../../../../lib/constants/admin';
import { courseFormSchema } from '../../../../../lib/validation/course';
import { requisiteTreeToText } from '../../../../../lib/utils/requisites';
import { formatGenEdFulfillments, getGenEdBadgeClasses } from '../../../../../lib/utils/genEdFormatting';
import RequisiteTreeDisplay from '../../../../components/RequisiteTreeDisplay';
import { adminCourseApi } from '../../../../../lib/admin-api';
import GenEdSelector from '../../../components/GenEdSelector';
import RequisiteBuilder from '../../../components/RequisiteBuilder';
import DepartmentAutocomplete from '../../../components/DepartmentAutocomplete';
import AutofillButton, { type AutofillData } from '../../new/components/AutofillButton';
import AutofillPreviewModal from '../../new/components/AutofillPreviewModal';
import { Save, ArrowLeft, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react';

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

export default function EditCoursePage() {
  const router = useRouter();
  const params = useParams();
  const courseId = decodeURIComponent(params.courseId as string);

  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autofillData, setAutofillData] = useState<AutofillData | null>(null);
  const [showAutofillModal, setShowAutofillModal] = useState(false);
  const [addSameAsCourse, setAddSameAsCourse] = useState(false);
  const [sameAsDepartment, setSameAsDepartment] = useState('');
  const [sameAsCourseNumber, setSameAsCourseNumber] = useState('');
  const [isRepeatableForCredit, setIsRepeatableForCredit] = useState(false);
  const [isUnlimitedRepeat, setIsUnlimitedRepeat] = useState(false);

  // Fetch existing course data
  const { data: course, isLoading, error } = useQuery({
    queryKey: ['admin-course', courseId],
    queryFn: () => adminCourseApi.getById(courseId),
  });

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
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
      gradingStatus: 'Letter Grade' as const,
      genEdFulfillments: [],
      requisites: [],
      repeatCreditLimit: null,
    }
  });

  // Reset form with fetched course data
  useEffect(() => {
    if (course) {
      reset({
        department: course.department,
        courseNumber: course.courseNumber,
        courseName: course.courseName,
        courseDescription: course.courseDescription,
        credits: course.credits,
        gradingStatus: course.gradingStatus,
        genEdFulfillments: course.genEdFulfillments,
        requisites: course.requisites,
        repeatCreditLimit: course.repeatCreditLimit,
      });

      // Set checkbox states based on existing data
      if (course.repeatCreditLimit !== null && course.repeatCreditLimit !== undefined) {
        setIsRepeatableForCredit(true);
        setIsUnlimitedRepeat(course.repeatCreditLimit === 0);
      }
    }
  }, [course, reset]);

  const watchedData = watch();

  // Handle autofill data from UNC catalog
  const handleAutofillData = (data: AutofillData) => {
    setAutofillData(data);
    setShowAutofillModal(true);
  };

  // Apply selected autofill changes to the form
  const handleApplyAutofillChanges = (changes: Partial<CourseFormData>) => {
    Object.entries(changes).forEach(([field, value]) => {
      setValue(field as keyof CourseFormData, value, { shouldDirty: true });
    });
    setShowAutofillModal(false);
    setAutofillData(null);
  };

  const onSubmit = async (data: CourseFormData) => {
    setIsSubmitting(true);
    try {
      // If adding a same as course
      if (addSameAsCourse && sameAsDepartment && sameAsCourseNumber) {
        const sameAsCourseId = `${sameAsDepartment} ${sameAsCourseNumber}`;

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
            sameAsCourseId: courseId,
          });
          console.log('Existing same as course updated to match');
        } else {
          // Create the "same as" course
          const sameAsCourseData: CourseFormData = {
            department: sameAsDepartment,
            courseNumber: sameAsCourseNumber,
            courseName: data.courseName,
            courseDescription: data.courseDescription,
            credits: data.credits,
            gradingStatus: data.gradingStatus,
            genEdFulfillments: data.genEdFulfillments,
            requisites: data.requisites,
            sameAsCourseId: courseId,
          };

          await adminCourseApi.create(sameAsCourseData);
          console.log('Same as course created successfully:', sameAsCourseData);
        }

        // Update the current course with the same as reference
        await adminCourseApi.update(courseId, {
          ...data,
          sameAsCourseId: sameAsCourseId,
        });
      } else {
        // Update the current course
        await adminCourseApi.update(courseId, data);

        // If this course has a "same as" course, update that one too
        if (course?.sameAsCourseId) {
          // Extract just the department and course number from the same as course
          const [sameAsDept, sameAsNum] = course.sameAsCourseId.split(' ');

          // Update the same as course with the same data but keeping its own dept/number
          await adminCourseApi.update(course.sameAsCourseId, {
            ...data,
            department: sameAsDept,
            courseNumber: sameAsNum,
          });
        }
      }

      router.push('/admin/courses');
    } catch (error) {
      console.error('Failed to update course:', error);
      alert('Failed to update course. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (isDirty) {
      if (window.confirm('You have unsaved changes. Are you sure you want to leave?')) {
        router.push('/admin/courses');
      }
    } else {
      router.push('/admin/courses');
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-center min-h-64">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <span className="ml-2 text-gray-700">Loading course...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <div className="flex">
            <AlertCircle className="h-5 w-5 text-red-400" />
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Error loading course</h3>
              <p className="mt-2 text-sm text-red-700">
                The course could not be loaded. Please try again or contact support if the problem persists.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-yellow-50 border border-yellow-200 rounded-md p-4">
          <div className="flex">
            <AlertCircle className="h-5 w-5 text-yellow-400" />
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">Course not found</h3>
              <p className="mt-2 text-sm text-yellow-700">
                The requested course could not be found.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const CoursePreview = () => (
    <div className="bg-white rounded-lg shadow-sm border p-6">
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            {watchedData.department && watchedData.courseNumber
              ? `${watchedData.department} ${watchedData.courseNumber}`
              : 'Course Code'}
          </h2>
          <h3 className="text-lg text-gray-700 mt-1">
            {watchedData.courseName || 'Course Name'}
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <span className="text-sm font-medium text-gray-700">Credits:</span>
            <div className="text-lg text-gray-900">{watchedData.credits}</div>
          </div>
          <div>
            <span className="text-sm font-medium text-gray-700">Grading:</span>
            <div className="text-lg text-gray-900">{watchedData.gradingStatus}</div>
          </div>
        </div>

        {watchedData.repeatCreditLimit !== null && watchedData.repeatCreditLimit !== undefined && (
          <div className="mt-4">
            <span className="text-sm font-medium text-gray-700">Repeatable for Credit:</span>
            <div className="text-lg text-gray-900">
              {watchedData.repeatCreditLimit === 0
                ? 'Unlimited'
                : `Up to ${watchedData.repeatCreditLimit} time${watchedData.repeatCreditLimit > 1 ? 's' : ''}`}
            </div>
          </div>
        )}

        <div>
          <span className="text-sm font-medium text-gray-700">Description:</span>
          <p className="mt-1 text-gray-900">
            {watchedData.courseDescription || 'No description provided'}
          </p>
        </div>

        {watchedData.genEdFulfillments && watchedData.genEdFulfillments.length > 0 && (
          <div>
            <span className="text-sm font-medium text-gray-700">General Education:</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {formatGenEdFulfillments(watchedData.genEdFulfillments).map((item, index) => (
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

        {watchedData.requisites && watchedData.requisites.length > 0 && (
          <div>
            <span className="text-sm font-medium text-gray-700">Requisites:</span>
            <div className="mt-3 space-y-3">
              {watchedData.requisites.map((rule) => (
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
              onClick={handleCancel}
              className="flex items-center text-gray-700 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back
            </button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Edit Course</h1>
              <p className="mt-2 text-gray-700">
                Update course information and requirements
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
              {isPreviewMode ? <EyeOff className="w-4 h-4 mr-2" /> : <Eye className="w-4 h-4 mr-2" />}
              {isPreviewMode ? 'Edit Mode' : 'Preview'}
            </button>
          </div>
        </div>
      </div>

      {/* Same As Course Warning */}
      {course?.sameAsCourseId && (
        <div className="mb-6 p-4 bg-purple-50 border border-purple-200 rounded-lg">
          <div className="flex items-start">
            <AlertCircle className="h-5 w-5 text-purple-600 mt-0.5 mr-3 flex-shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-purple-900">Identical Course Link</h3>
              <p className="text-sm text-purple-800 mt-1">
                This course is identical to{' '}
                <Link
                  href={`/admin/courses/${encodeURIComponent(course.sameAsCourseId)}/view`}
                  className="font-semibold underline hover:text-purple-900"
                >
                  {course.sameAsCourseId}
                </Link>
                . Any changes you make here will automatically be applied to {course.sameAsCourseId} as well,
                except for the department and course number.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8">
        {/* Form */}
        {!isPreviewMode && (
          <div>
            <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-8">
              {/* Basic Information */}
              <div className="bg-white rounded-lg shadow-sm border p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-6">Basic Information</h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Department */}
                  <div>
                    <label htmlFor="department" className="block text-sm font-medium text-gray-700 mb-2">
                      Department <span className="text-red-500">*</span>
                    </label>
                    <Controller
                      name="department"
                      control={control}
                      render={({ field }) => (
                        <DepartmentAutocomplete
                          value={field.value}
                          onChange={field.onChange}
                          error={errors.department?.message}
                        />
                      )}
                    />
                  </div>

                  {/* Course Number */}
                  <div>
                    <label htmlFor="courseNumber" className="block text-sm font-medium text-gray-700 mb-2">
                      Course Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      {...register('courseNumber')}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                      placeholder="e.g., 110, 232A, 550L"
                    />
                    {errors.courseNumber && (
                      <p className="mt-1 text-sm text-red-600">{errors.courseNumber.message}</p>
                    )}

                    {/* Autofill Button */}
                    <div className="mt-3">
                      <AutofillButton
                        department={watchedData.department}
                        courseNumber={watchedData.courseNumber}
                        onAutofillData={handleAutofillData}
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                </div>

                {/* Course Name */}
                <div className="mt-6">
                  <label htmlFor="courseName" className="block text-sm font-medium text-gray-700 mb-2">
                    Course Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    {...register('courseName')}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                    placeholder="e.g., Introduction to Computer Science"
                  />
                  {errors.courseName && (
                    <p className="mt-1 text-sm text-red-600">{errors.courseName.message}</p>
                  )}
                </div>

                {/* Course Description */}
                <div className="mt-6">
                  <label htmlFor="courseDescription" className="block text-sm font-medium text-gray-700 mb-2">
                    Course Description
                  </label>
                  <textarea
                    {...register('courseDescription')}
                    rows={4}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                    placeholder="Detailed description of the course content, objectives, and learning outcomes..."
                  />
                  {errors.courseDescription && (
                    <p className="mt-1 text-sm text-red-600">{errors.courseDescription.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                  {/* Credits */}
                  <div>
                    <label htmlFor="credits" className="block text-sm font-medium text-gray-700 mb-2">
                      Credits <span className="text-red-500">*</span>
                    </label>
                    <select
                      {...register('credits', { valueAsNumber: true })}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                    >
                      {COMMON_CREDIT_VALUES.map(credit => (
                        <option key={credit} value={credit}>
                          {credit} {credit === 1 ? 'Credit' : 'Credits'}
                        </option>
                      ))}
                    </select>
                    {errors.credits && (
                      <p className="mt-1 text-sm text-red-600">{errors.credits.message}</p>
                    )}
                  </div>

                  {/* Grading Status */}
                  <div>
                    <label htmlFor="gradingStatus" className="block text-sm font-medium text-gray-700 mb-2">
                      Grading Status <span className="text-red-500">*</span>
                    </label>
                    <select
                      {...register('gradingStatus')}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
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

              {/* Add Identical Course Section (only show if no same as course exists) */}
              {!course?.sameAsCourseId && (
                <div className="bg-white shadow rounded-lg p-6">
                  <h2 className="text-lg font-medium text-gray-900 mb-4">Link Identical Course (Optional)</h2>
                  <p className="text-sm text-gray-600 mb-4">
                    If this course is identical to another course (e.g., STOR 435 = MATH 535), you can link them here.
                    If the other course already exists, it will be updated to match. If it doesn't exist, it will be created.
                  </p>

                  <div className="flex items-center mb-4">
                    <input
                      type="checkbox"
                      id="addSameAsCourse"
                      checked={addSameAsCourse}
                      onChange={(e) => setAddSameAsCourse(e.target.checked)}
                      className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                    />
                    <label htmlFor="addSameAsCourse" className="ml-2 text-sm font-medium text-gray-700">
                      Link to identical course
                    </label>
                  </div>

                  {addSameAsCourse && (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 mt-4 p-4 bg-blue-50 rounded-lg">
                      <div>
                        <label htmlFor="sameAsDepartment" className="block text-sm font-medium text-gray-700">
                          Identical Course Department *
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
                          Identical Course Number *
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
                            <strong>Will link:</strong> {course?.department} {course?.courseNumber} ↔ {sameAsDepartment} {sameAsCourseNumber}
                            <br />
                            <span className="text-xs text-gray-500 mt-1 block">
                              Both courses will be identical and changes to one will apply to the other.
                            </span>
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* General Education Requirements */}
              <div className="bg-white rounded-lg shadow-sm border p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-6">General Education Requirements</h2>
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
              <div className="bg-white rounded-lg shadow-sm border p-6">
                <h2 className="text-lg font-semibold text-gray-900 mb-6">Prerequisites</h2>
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

              {/* Submit Buttons */}
              <div className="flex items-center justify-end space-x-4 pt-6">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-6 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isValid || isSubmitting}
                  className="flex items-center px-6 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-2" />
                      Update Course
                    </>
                  )}
                </button>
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
          currentFormData={watchedData}
          onApplyChanges={handleApplyAutofillChanges}
        />
      )}
    </div>
  );
}