'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Save,
  X,
  Award,
  AlertCircle,
  CheckCircle,
  ArrowLeft
} from 'lucide-react';
import { genEdApi } from '@/lib/api';
import { GenEdCategoryDB, GenEdCategoryFormData } from '@/types/admin';

interface GenEdCategoryFormProps {
  categoryId?: number;
  mode: 'create' | 'edit';
}

export default function GenEdCategoryForm({ categoryId, mode }: GenEdCategoryFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [formData, setFormData] = useState<GenEdCategoryFormData>({
    category_code: '',
    category_name: '',
    description: '',
    category_group: 'First-Year Foundations',
    is_active: true,
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Get available category groups
  const { data: categoryGroups } = useQuery({
    queryKey: ['gen-ed-category-groups'],
    queryFn: () => genEdApi.getCategoryGroups(),
  });

  // Get existing category data for edit mode
  const { data: existingCategory, isLoading } = useQuery({
    queryKey: ['gen-ed-category', categoryId],
    queryFn: () => genEdApi.getCategory(categoryId!),
    enabled: mode === 'edit' && !!categoryId,
  });

  // Create mutation
  const createMutation = useMutation({
    mutationFn: (data: GenEdCategoryFormData) => genEdApi.createCategory(data),
    onSuccess: (newCategory) => {
      queryClient.invalidateQueries({ queryKey: ['gen-ed-categories'] });
      router.push('/admin/gen-ed');
    },
    onError: (error: any) => {
      console.error('Failed to create category:', error);
      if (error.response?.data?.errors) {
        setErrors(error.response.data.errors);
      }
    },
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: (data: Partial<GenEdCategoryFormData>) =>
      genEdApi.updateCategory(categoryId!, data),
    onSuccess: (updatedCategory) => {
      queryClient.invalidateQueries({ queryKey: ['gen-ed-categories'] });
      queryClient.invalidateQueries({ queryKey: ['gen-ed-category', categoryId] });
      router.push('/admin/gen-ed');
    },
    onError: (error: any) => {
      console.error('Failed to update category:', error);
      if (error.response?.data?.errors) {
        setErrors(error.response.data.errors);
      }
    },
  });

  // Populate form data for edit mode
  useEffect(() => {
    if (mode === 'edit' && existingCategory) {
      setFormData({
        category_code: existingCategory.category_code,
        category_name: existingCategory.category_name,
        description: existingCategory.description || '',
        category_group: existingCategory.category_group,
        is_active: existingCategory.is_active,
      });
    }
  }, [mode, existingCategory]);

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.category_code.trim()) {
      newErrors.category_code = 'Category code is required';
    } else if (!/^[A-Z0-9-]+$/.test(formData.category_code)) {
      newErrors.category_code = 'Category code must contain only uppercase letters, numbers, and hyphens';
    }

    if (!formData.category_name.trim()) {
      newErrors.category_name = 'Category name is required';
    }

    if (!formData.category_group.trim()) {
      newErrors.category_group = 'Category group is required';
    }


    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    if (mode === 'create') {
      createMutation.mutate(formData);
    } else {
      updateMutation.mutate(formData);
    }
  };

  const handleInputChange = (field: keyof GenEdCategoryFormData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));

    // Clear error for this field
    if (errors[field]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  if (mode === 'edit' && isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-6"></div>
          <div className="space-y-4">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-12 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Form Container */}
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <button
            onClick={() => router.back()}
            className="p-2 text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3">
            <Award className="w-8 h-8 text-blue-600" />
            <div>
              <h1 className="text-3xl font-bold text-gray-900">
                {mode === 'create' ? 'Create Gen Ed Requirement' : 'Edit Gen Ed Requirement'}
              </h1>
              <p className="text-gray-700 mt-1">
                {mode === 'create'
                  ? 'Add a new general education requirement category'
                  : 'Update the general education requirement details'
                }
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <div>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="bg-white rounded-lg border p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Basic Information</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Category Code */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Category Code *
                </label>
                <input
                  type="text"
                  value={formData.category_code}
                  onChange={(e) => handleInputChange('category_code', e.target.value.toUpperCase())}
                  placeholder="e.g., FC-AESTH, FY-SEMINAR"
                  className={`w-full px-3 py-2 border rounded-md shadow-sm bg-white text-gray-900 placeholder-gray-500 focus:border-blue-500 focus:ring-blue-500 ${
                    errors.category_code ? 'border-red-300' : 'border-gray-300'
                  }`}
                />
                {errors.category_code && (
                  <p className="mt-1 text-sm text-red-600">{errors.category_code}</p>
                )}
                <p className="mt-1 text-xs text-gray-700">
                  Unique identifier using uppercase letters, numbers, and hyphens
                </p>
              </div>

              {/* Category Group */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Category Group *
                </label>
                <select
                  value={formData.category_group}
                  onChange={(e) => handleInputChange('category_group', e.target.value)}
                  className={`w-full px-3 py-2 border rounded-md shadow-sm bg-white text-gray-900 focus:border-blue-500 focus:ring-blue-500 ${
                    errors.category_group ? 'border-red-300' : 'border-gray-300'
                  }`}
                >
                  {categoryGroups?.map(group => (
                    <option key={group} value={group}>{group}</option>
                  ))}
                </select>
                {errors.category_group && (
                  <p className="mt-1 text-sm text-red-600">{errors.category_group}</p>
                )}
              </div>
            </div>

            {/* Category Name */}
            <div className="mt-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Category Name *
              </label>
              <input
                type="text"
                value={formData.category_name}
                onChange={(e) => handleInputChange('category_name', e.target.value)}
                placeholder="e.g., Aesthetic and Interpretive Analysis"
                className={`w-full px-3 py-2 border rounded-md shadow-sm bg-white text-gray-900 placeholder-gray-500 focus:border-blue-500 focus:ring-blue-500 ${
                  errors.category_name ? 'border-red-300' : 'border-gray-300'
                }`}
              />
              {errors.category_name && (
                <p className="mt-1 text-sm text-red-600">{errors.category_name}</p>
              )}
            </div>

            {/* Description */}
            <div className="mt-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                placeholder="Optional detailed description of the requirement"
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm bg-white text-gray-900 placeholder-gray-500 focus:border-blue-500 focus:ring-blue-500"
              />
            </div>

            {/* Active Status */}
            <div className="mt-6">
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={formData.is_active}
                  onChange={(e) => handleInputChange('is_active', e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-gray-700">Active requirement</span>
              </label>
              <p className="mt-1 text-xs text-gray-700 ml-6">
                Inactive requirements won't appear in course creation forms
              </p>
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-between bg-white rounded-lg border p-6">
            <button
              type="button"
              onClick={() => router.back()}
              className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  {mode === 'create' ? 'Creating...' : 'Saving...'}
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  {mode === 'create' ? 'Create Requirement' : 'Save Changes'}
                </>
              )}
            </button>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}