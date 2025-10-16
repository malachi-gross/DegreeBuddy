import { z } from 'zod';
import type { CourseFormData, RequisiteRule, GenEdFulfillment, ValidationError } from '../../types/admin';

// Define valid gen ed values for runtime validation
const genEdValues = [
  'FY-THRIVE', 'FY-DATA', 'FY-SEMINAR', 'FY-LAUNCH', 'FY-WRITING', 'GLBL-LANG',
  'FC-AESTH', 'FC-CREATE', 'FC-PAST', 'FC-VALUES', 'FC-GLOBAL', 'FC-NATSCI',
  'FC-POWER', 'FC-QUANT', 'FC-KNOWING', 'FC-LAB',
  'RESEARCH', 'HI-INTERN', 'HI-SERVICE', 'HI-PERFORM', 'HI-LEARNTA',
  'HI-GENERAL', 'HI-COIL', 'COMMBEYOND', 'INTERDISCI', 'LIFE-FIT', 'FAD'
] as const;

// Zod schema for course form validation
export const courseFormSchema = z.object({
  department: z.string()
    .min(2, 'Department code must be at least 2 characters')
    .max(8, 'Department code must be 8 characters or less')
    .regex(/^[A-Z]+$/, 'Department code must contain only uppercase letters'),

  courseNumber: z.string()
    .min(1, 'Course number is required')
    .max(10, 'Course number must be 10 characters or less')
    .regex(/^[0-9]+[A-Z]*$/, 'Course number must start with digits and can end with letters'),

  courseName: z.string()
    .min(3, 'Course name must be at least 3 characters')
    .max(100, 'Course name must be 100 characters or less'),

  courseDescription: z.string()
    .min(10, 'Course description must be at least 10 characters')
    .max(2000, 'Course description must be 2000 characters or less'),

  credits: z.number()
    .min(0.5, 'Credits must be at least 0.5')
    .max(20, 'Credits cannot exceed 20')
    .refine((val) => val % 0.5 === 0, 'Credits must be in increments of 0.5'),

  gradingStatus: z.enum(['Letter Grade', 'Pass/Fail']),

  genEdFulfillments: z.array(z.enum(genEdValues)).default([]),

  requisites: z.array(z.any()).default([]), // We'll validate requisites separately

  repeatCreditLimit: z.number()
    .int('Repeat limit must be a whole number')
    .min(0, 'Repeat limit must be at least 0')
    .max(99, 'Repeat limit cannot exceed 99')
    .nullable()
    .optional(),
});

export type CourseFormSchema = z.infer<typeof courseFormSchema>;

// Validate course form data
export const validateCourseForm = (data: CourseFormData): { isValid: boolean; errors: ValidationError[] } => {
  const errors: ValidationError[] = [];

  try {
    courseFormSchema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      error.issues.forEach((err: z.ZodIssue) => {
        errors.push({
          field: err.path.join('.'),
          message: err.message
        });
      });
    }
  }

  // Additional custom validations
  if (data.department && data.courseNumber) {
    const courseId = `${data.department} ${data.courseNumber}`;
    if (courseId.length > 15) {
      errors.push({
        field: 'courseNumber',
        message: 'Combined department and course number must be 15 characters or less'
      });
    }
  }

  // Validate requisites structure
  if (data.requisites && data.requisites.length > 0) {
    const requisiteErrors = validateRequisites(data.requisites);
    errors.push(...requisiteErrors);
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

// Validate requisite rules
export const validateRequisites = (requisites: RequisiteRule[]): ValidationError[] => {
  const errors: ValidationError[] = [];

  requisites.forEach((rule, index) => {
    if (!rule.id) {
      errors.push({
        field: `requisites.${index}.id`,
        message: 'Requisite rule must have an ID'
      });
    }

    if (!rule.requisiteType) {
      errors.push({
        field: `requisites.${index}.requisiteType`,
        message: 'Requisite type is required'
      });
    }

    if (!rule.expression) {
      errors.push({
        field: `requisites.${index}.expression`,
        message: 'Requisite expression is required'
      });
    } else {
      // Validate the expression tree
      const expressionErrors = validateRequisiteExpression(rule.expression, `requisites.${index}.expression`);
      errors.push(...expressionErrors);
    }
  });

  return errors;
};

// Validate a requisite expression tree
const validateRequisiteExpression = (node: any, fieldPath: string): ValidationError[] => {
  const errors: ValidationError[] = [];

  if (!node.id) {
    errors.push({
      field: `${fieldPath}.id`,
      message: 'Requisite node must have an ID'
    });
  }

  if (!node.type || !['course', 'group'].includes(node.type)) {
    errors.push({
      field: `${fieldPath}.type`,
      message: 'Requisite node type must be either "course" or "group"'
    });
  }

  if (node.type === 'course') {
    if (!node.course || !node.course.department || !node.course.number) {
      errors.push({
        field: `${fieldPath}.course`,
        message: 'Course node must have valid course reference'
      });
    }
  } else if (node.type === 'group') {
    if (node.children && node.children.length > 1 && !node.operator) {
      errors.push({
        field: `${fieldPath}.operator`,
        message: 'Group with multiple children must have an operator (AND/OR)'
      });
    }

    if (node.children) {
      node.children.forEach((child: any, childIndex: number) => {
        const childErrors = validateRequisiteExpression(child, `${fieldPath}.children.${childIndex}`);
        errors.push(...childErrors);
      });
    }
  }

  return errors;
};

// Helper function to check for circular dependencies in requisites
export const checkCircularDependency = (courseId: string, requisites: RequisiteRule[]): boolean => {
  const visited = new Set<string>();

  const hasCircularDep = (currentCourseId: string, rules: RequisiteRule[]): boolean => {
    if (visited.has(currentCourseId)) {
      return true; // Circular dependency found
    }

    visited.add(currentCourseId);

    for (const rule of rules) {
      if (containsCourse(rule.expression, courseId)) {
        return true; // Course depends on itself
      }
    }

    visited.delete(currentCourseId);
    return false;
  };

  return hasCircularDep(courseId, requisites);
};

// Helper function to check if an expression contains a specific course
const containsCourse = (node: any, courseId: string): boolean => {
  if (node.type === 'course' && node.course) {
    const nodeCourseId = `${node.course.department} ${node.course.number}`;
    return nodeCourseId === courseId;
  }

  if (node.type === 'group' && node.children) {
    return node.children.some((child: any) => containsCourse(child, courseId));
  }

  return false;
};

// Generate a unique course ID
export const generateCourseId = (department: string, courseNumber: string): string => {
  return `${department.toUpperCase().trim()} ${courseNumber.toUpperCase().trim()}`;
};

// Validate gen-ed fulfillments
export const validateGenEdFulfillments = (fulfillments: GenEdFulfillment[]): ValidationError[] => {
  const errors: ValidationError[] = [];

  // Check for duplicates
  const uniqueFulfillments = new Set(fulfillments);
  if (uniqueFulfillments.size !== fulfillments.length) {
    errors.push({
      field: 'genEdFulfillments',
      message: 'Duplicate general education fulfillments are not allowed'
    });
  }

  return errors;
};