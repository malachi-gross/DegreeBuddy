'use client';

import React from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { adminCourseApi } from '../../../../../lib/admin-api';
import { requisiteTreeToText } from '../../../../../lib/utils/requisites';
import { formatGenEdFulfillments, getGenEdBadgeClasses } from '../../../../../lib/utils/genEdFormatting';
import RequisiteTreeDisplay from '../../../../components/RequisiteTreeDisplay';
import { ArrowLeft, Edit, AlertCircle, Loader2, BookOpen, GraduationCap, Clock, CheckCircle } from 'lucide-react';
import Link from 'next/link';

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

export default function ViewCoursePage() {
  const router = useRouter();
  const params = useParams();
  const courseId = decodeURIComponent(params.courseId as string);
  const [showTextView, setShowTextView] = React.useState<Record<string, boolean>>({});

  // Fetch course data
  const { data: course, isLoading, error } = useQuery({
    queryKey: ['admin-course', courseId],
    queryFn: () => adminCourseApi.getById(courseId),
  });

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

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => router.push('/admin/courses')}
              className="flex items-center text-gray-700 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back
            </button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Course Details</h1>
              <p className="mt-2 text-gray-700">
                View comprehensive course information and requirements
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            <Link
              href={`/admin/courses/${courseId}/edit`}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Edit className="w-4 h-4 mr-2" />
              Edit Course
            </Link>
          </div>
        </div>
      </div>

      {/* Course Overview Card */}
      <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center space-x-3 mb-4">
              <div className="bg-blue-100 p-2 rounded-lg">
                <BookOpen className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-gray-900">
                  {course.department} {course.courseNumber}
                </h2>
                <p className="text-lg text-gray-700">{course.courseName}</p>
              </div>
            </div>

            {/* Same As Course Badge */}
            {course.sameAsCourseId && (
              <div className="mb-4 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                <div className="flex items-center space-x-2">
                  <span className="text-sm font-medium text-purple-900">
                    Same as:
                  </span>
                  <Link
                    href={`/admin/courses/${encodeURIComponent(course.sameAsCourseId)}/view`}
                    className="text-sm font-semibold text-purple-700 hover:text-purple-900 underline"
                  >
                    {course.sameAsCourseId}
                  </Link>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div className="flex items-center space-x-2">
                <GraduationCap className="w-4 h-4 text-gray-700" />
                <span className="text-sm text-gray-700">Credits:</span>
                <span className="font-medium">{course.credits}</span>
              </div>
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-4 h-4 text-gray-700" />
                <span className="text-sm text-gray-700">Grading:</span>
                <span className="font-medium">{course.gradingStatus}</span>
              </div>
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-gray-700" />
                <span className="text-sm text-gray-700">Status:</span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${course.isActive
                  ? 'bg-green-100 text-green-800'
                  : 'bg-red-100 text-red-800'
                  }`}>
                  {course.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
            </div>

            {/* Repeatable for Credit */}
            {course.repeatCreditLimit !== null && course.repeatCreditLimit !== undefined && (
              <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="flex items-start space-x-2">
                  <CheckCircle className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="text-sm font-medium text-blue-900">Repeatable for Credit</span>
                    <p className="text-sm text-blue-800 mt-1">
                      {course.repeatCreditLimit === 0
                        ? 'This course can be repeated for credit unlimited times.'
                        : `This course can be repeated for credit up to ${course.repeatCreditLimit} time${course.repeatCreditLimit > 1 ? 's' : ''}.`}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Course Description */}
      <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Course Description</h3>
        <div className="prose max-w-none">
          <p className="text-gray-700 leading-relaxed">
            {course.courseDescription || 'No description provided.'}
          </p>
        </div>
      </div>

      {/* General Education Requirements */}
      {course.genEdFulfillments && course.genEdFulfillments.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">General Education Requirements</h3>
          <div className="flex flex-wrap gap-2">
            {formatGenEdFulfillments(course.genEdFulfillments).map((item, index) => (
              <span
                key={index}
                className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${getGenEdBadgeClasses(item.isFocusCapacity)}`}
                title={item.isFocusCapacity && item.originalCodes.length > 1 ? `Can fulfill any one of: ${item.originalCodes.join(', ')}` : undefined}
              >
                {item.text}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Prerequisites */}
      {course.requisites && course.requisites.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Prerequisites</h3>
          <div className="space-y-6">
            {course.requisites.map((rule) => (
              <div key={rule.id} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                    {formatRequisiteType(rule.requisiteType)}
                  </span>
                  <button
                    onClick={() => setShowTextView(prev => ({
                      ...prev,
                      [rule.id]: !prev[rule.id]
                    }))}
                    className="text-xs text-gray-700 hover:text-gray-700 font-medium"
                  >
                    {showTextView[rule.id] ? 'Show as tree' : 'Show as text'}
                  </button>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  {showTextView[rule.id] ? (
                    <div className="text-gray-700 font-mono text-sm whitespace-pre-wrap">
                      {requisiteTreeToText(rule.expression)}
                    </div>
                  ) : (
                    <RequisiteTreeDisplay node={rule.expression} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Course Metadata */}
      <div className="bg-white rounded-lg shadow-sm border p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Course Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Course ID</label>
            <p className="text-gray-900">{course.id}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
            <p className="text-gray-900">{course.department}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Course Number</label>
            <p className="text-gray-900">{course.courseNumber}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Credits</label>
            <p className="text-gray-900">{course.credits} {course.credits === 1 ? 'Credit' : 'Credits'}</p>
          </div>
          {course.createdAt && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Created</label>
              <p className="text-gray-900">{new Date(course.createdAt).toLocaleDateString()}</p>
            </div>
          )}
          {course.updatedAt && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Last Updated</label>
              <p className="text-gray-900">{new Date(course.updatedAt).toLocaleDateString()}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}