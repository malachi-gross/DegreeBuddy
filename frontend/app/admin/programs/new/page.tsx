'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type {
  ProgramFormData,
  ProgramRequirementSection,
  RequirementSectionType,
  ProgramType,
  DegreeType,
  ProgramRequirement
} from '../../../../types/admin';
import { createGroupNode, generateProgramNodeId } from '../../../../lib/utils/program-requirements';
import { PROGRAM_TYPES, REQUIREMENT_SECTIONS } from '../../../../lib/constants/admin';
import { adminProgramApi } from '../../../../lib/admin-api';
import ProgramRequirementBuilder from '../../components/ProgramRequirementBuilder';
import {
  Save,
  ArrowLeft,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  GraduationCap,
  AlertCircle,
  Copy
} from 'lucide-react';

const programFormSchema = z.object({
  programName: z.string()
    .min(3, 'Program name must be at least 3 characters')
    .max(100, 'Program name must be 100 characters or less'),

  programType: z.enum(['Major', 'Minor']),

  degreeType: z.enum(['B.A.', 'B.S.']).nullable(),

  description: z.string()
    .min(10, 'Description must be at least 10 characters')
    .max(1000, 'Description must be 1000 characters or less'),

  totalCreditsRequired: z.number()
    .min(1, 'Total credits must be at least 1')
    .max(200, 'Total credits cannot exceed 200'),

  sections: z.array(z.any()).min(1, 'At least one section is required'),
});

const createDefaultRequirement = (sectionTitle: string): ProgramRequirement => ({
  id: `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
  name: `${sectionTitle} Requirements`,
  expression: createGroupNode('AND', []),
});

export default function NewProgramPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isValid, isDirty }
  } = useForm<ProgramFormData>({
    resolver: zodResolver(programFormSchema),
    defaultValues: {
      programName: '',
      programType: 'Major',
      degreeType: 'B.A.',
      description: '',
      totalCreditsRequired: 120,
      sections: [
        {
          id: `section_${Date.now()}`,
          sectionType: 'Core Requirements',
          title: 'Core Requirements',
          requirements: [createDefaultRequirement('Core')],
          isRequired: true,
        },
        {
          id: `section_${Date.now() + 1}`,
          sectionType: 'Additional Requirements',
          title: 'Additional Requirements',
          requirements: [createDefaultRequirement('Additional')],
          isRequired: true,
        }
      ],
    },
    mode: 'onChange'
  });

  const formData = watch();

  const generateSectionId = () => `section_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const addSection = (sectionType: RequirementSectionType) => {
    const newSection: ProgramRequirementSection = {
      id: generateSectionId(),
      sectionType,
      title: sectionType,
      requirements: [createDefaultRequirement(sectionType.replace(' Requirements', ''))],
      isRequired: true,
    };

    setValue('sections', [...formData.sections, newSection]);
  };

  const updateSection = (index: number, updatedSection: ProgramRequirementSection) => {
    const updatedSections = [...formData.sections];
    updatedSections[index] = updatedSection;
    setValue('sections', updatedSections);
  };

  const removeSection = (index: number) => {
    const updatedSections = formData.sections.filter((_, i) => i !== index);
    setValue('sections', updatedSections);
  };

  const duplicateSection = (index: number) => {
    const sectionToDuplicate = formData.sections[index];
    const duplicatedSection: ProgramRequirementSection = {
      ...sectionToDuplicate,
      id: generateSectionId(),
      title: `${sectionToDuplicate.title} (Copy)`,
    };
    const updatedSections = [...formData.sections];
    updatedSections.splice(index + 1, 0, duplicatedSection);
    setValue('sections', updatedSections);
  };

  const toggleSectionExpansion = (sectionId: string) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(sectionId)) {
      newExpanded.delete(sectionId);
    } else {
      newExpanded.add(sectionId);
    }
    setExpandedSections(newExpanded);
  };

  const onSubmit = async (data: ProgramFormData) => {
    setIsSubmitting(true);
    try {
      // Call the API to create the program
      await adminProgramApi.create(data);

      console.log('Program created successfully:', data);

      // Invalidate program-related queries to refresh the dashboard
      queryClient.invalidateQueries({ queryKey: ['admin-programs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-program-stats'] });

      // Redirect to program list
      router.push('/admin/programs');
    } catch (error) {
      console.error('Error creating program:', error);
      alert(error instanceof Error ? error.message : 'Failed to create program');
    } finally {
      setIsSubmitting(false);
    }
  };

  const calculateTotalCredits = () => {
    return formData.sections.reduce((total, section) => {
      return total + (section.rules || []).reduce((sectionTotal, rule) => {
        if (rule.type === 'specific_courses' && rule.courses) {
          return sectionTotal + rule.courses.reduce((sum, course) => sum + course.credits, 0);
        }
        if (rule.type === 'credit_requirement' && rule.minCredits) {
          return sectionTotal + rule.minCredits;
        }
        return sectionTotal;
      }, 0);
    }, 0);
  };

  const ProgramPreview = () => (
    <div className="bg-white rounded-lg shadow-sm border p-6">
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            {formData.programName || 'Program Name'}
          </h2>
          <div className="flex items-center gap-4 mt-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium bg-blue-100 text-blue-800">
              {formData.programType}
            </span>
            {formData.degreeType && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium bg-green-100 text-green-800">
                {formData.degreeType}
              </span>
            )}
          </div>
        </div>

        <div>
          <span className="text-sm font-medium text-gray-500">Description:</span>
          <p className="mt-1 text-gray-900">
            {formData.description || 'No description provided'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <span className="text-sm font-medium text-gray-500">Required Credits:</span>
            <div className="text-lg">{formData.totalCreditsRequired}</div>
          </div>
          <div>
            <span className="text-sm font-medium text-gray-500">Estimated Credits:</span>
            <div className="text-lg">{calculateTotalCredits()}</div>
          </div>
        </div>

        <div>
          <span className="text-sm font-medium text-gray-500">Sections:</span>
          <div className="mt-2 space-y-3">
            {formData.sections.map((section, index) => (
              <div key={section.id} className="border rounded-md p-3">
                <div className="font-medium text-gray-900">{section.title}</div>
                <div className="text-sm text-gray-600 mt-1">
                  {section.requirements?.length || 0} requirement(s)
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => router.back()}
              className="flex items-center text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back
            </button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Create New Program</h1>
              <p className="text-gray-600 mt-1">
                Design a major or minor program with requirements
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

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Form */}
        <div className={`${isPreviewMode ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            {/* Basic Information */}
            <div className="bg-white shadow rounded-lg p-6">
              <h2 className="text-lg font-medium text-gray-900 mb-6">Program Information</h2>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="programName" className="block text-sm font-medium text-gray-700">
                    Program Name *
                  </label>
                  <input
                    type="text"
                    id="programName"
                    {...register('programName')}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                    placeholder="e.g., Computer Science, English Literature"
                  />
                  {errors.programName && (
                    <p className="mt-1 text-sm text-red-600">{errors.programName.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="programType" className="block text-sm font-medium text-gray-700">
                    Program Type *
                  </label>
                  <Controller
                    name="programType"
                    control={control}
                    render={({ field }) => (
                      <select
                        {...field}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                        onChange={(e) => {
                          const programType = e.target.value as ProgramType;
                          field.onChange(programType);

                          // Auto-set appropriate credit range and degree type
                          const programInfo = PROGRAM_TYPES[programType];
                          setValue('totalCreditsRequired', programInfo.minCredits);

                          if (programType === 'Major') {
                            setValue('degreeType', 'B.A.');
                          } else {
                            setValue('degreeType', null);
                          }
                        }}
                      >
                        <option value="Major">Major</option>
                        <option value="Minor">Minor</option>
                      </select>
                    )}
                  />
                  {errors.programType && (
                    <p className="mt-1 text-sm text-red-600">{errors.programType.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="degreeType" className="block text-sm font-medium text-gray-700">
                    Degree Type
                  </label>
                  <select
                    {...register('degreeType')}
                    disabled={formData.programType !== 'Major'}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2 disabled:bg-gray-100"
                  >
                    {formData.programType !== 'Major' && <option value="">Not Applicable</option>}
                    <option value="B.A.">Bachelor of Arts (B.A.)</option>
                    <option value="B.S.">Bachelor of Science (B.S.)</option>
                  </select>
                  {errors.degreeType && (
                    <p className="mt-1 text-sm text-red-600">{errors.degreeType.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="totalCreditsRequired" className="block text-sm font-medium text-gray-700">
                    Total Credits Required *
                  </label>
                  <input
                    type="number"
                    id="totalCreditsRequired"
                    min={PROGRAM_TYPES[formData.programType]?.minCredits || 1}
                    max={PROGRAM_TYPES[formData.programType]?.maxCredits || 200}
                    {...register('totalCreditsRequired', { valueAsNumber: true })}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Recommended range: {PROGRAM_TYPES[formData.programType]?.minCredits}-{PROGRAM_TYPES[formData.programType]?.maxCredits} credits
                  </p>
                  {errors.totalCreditsRequired && (
                    <p className="mt-1 text-sm text-red-600">{errors.totalCreditsRequired.message}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="description" className="block text-sm font-medium text-gray-700">
                    Program Description *
                  </label>
                  <textarea
                    id="description"
                    rows={4}
                    {...register('description')}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                    placeholder="Describe the program's objectives, career outcomes, and key features..."
                  />
                  {errors.description && (
                    <p className="mt-1 text-sm text-red-600">{errors.description.message}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Program Sections */}
            <div className="bg-white shadow rounded-lg p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-lg font-medium text-gray-900">Program Requirements</h2>
                  <p className="text-sm text-gray-600 mt-1">
                    Define the requirements for each section of the program
                  </p>
                </div>
                <div className="flex gap-2">
                  {REQUIREMENT_SECTIONS.map(sectionType => (
                    <button
                      key={sectionType}
                      type="button"
                      onClick={() => addSection(sectionType)}
                      disabled={formData.sections.some(s => s.sectionType === sectionType)}
                      className="px-3 py-2 text-sm bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      + {sectionType}
                    </button>
                  ))}
                </div>
              </div>

              {formData.sections.length === 0 && (
                <div className="text-center py-8 text-gray-500 border-2 border-dashed border-gray-300 rounded-lg">
                  <GraduationCap className="w-8 h-8 mx-auto mb-3 text-gray-400" />
                  <p className="text-lg font-medium">No sections defined</p>
                  <p className="text-sm">Add requirement sections using the buttons above</p>
                </div>
              )}

              <div className="space-y-6">
                {formData.sections.map((section, index) => {
                  const isExpanded = expandedSections.has(section.id);

                  return (
                    <div key={section.id} className="border border-gray-200 rounded-lg">
                      <div className="flex items-center justify-between p-4 bg-gray-50 rounded-t-lg">
                        <div className="flex items-center space-x-3">
                          <button
                            type="button"
                            onClick={() => toggleSectionExpansion(section.id)}
                            className="flex items-center space-x-2"
                          >
                            {isExpanded ? (
                              <EyeOff className="w-4 h-4 text-gray-500" />
                            ) : (
                              <Eye className="w-4 h-4 text-gray-500" />
                            )}
                            <span className="font-medium text-gray-900">{section.title}</span>
                          </button>
                          <span className="text-sm text-gray-500">
                            {section.rules?.length || 0} rule(s)
                          </span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <button
                            type="button"
                            onClick={() => duplicateSection(index)}
                            className="p-1 text-gray-400 hover:text-gray-600"
                            title="Duplicate section"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSection(index)}
                            className="p-1 text-red-400 hover:text-red-600"
                            title="Remove section"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="p-4">
                          <div className="space-y-4 mb-6">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-1">
                                Section Title
                              </label>
                              <input
                                type="text"
                                value={section.title}
                                onChange={(e) => updateSection(index, { ...section, title: e.target.value })}
                                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-2"
                              />
                            </div>
                          </div>

                          <ProgramRequirementBuilder
                            requirements={section.requirements}
                            onChange={(requirements) => updateSection(index, { ...section, requirements })}
                            sectionTitle={section.title}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Form Actions */}
            <div className="flex justify-between items-center pt-6 border-t border-gray-200">
              <div className="flex items-center text-sm text-gray-500">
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
                  onClick={() => router.push('/admin/programs')}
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
                      Create Program
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Preview Panel */}
        {isPreviewMode && (
          <div className="lg:col-span-1">
            <div className="sticky top-8">
              <h3 className="text-lg font-medium text-gray-900 mb-4">Program Preview</h3>
              <ProgramPreview />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}