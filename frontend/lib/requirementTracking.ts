import { Program, RequirementEvaluation, RequirementOption, RequirementCompletionStatus, LevelRequirementEvaluation } from '@/types/program';
import { PlannedCourse } from '@/types/planner';
import { Course } from '@/types/course';

/**
 * Helper function to check if a course satisfies a level requirement,
 * considering "same as" equivalents.
 *
 * For example, if requirement is "3 MATH 500+ courses" and student took STOR 435
 * which is same as MATH 535, then STOR 435 should count toward the requirement.
 */
function courseMatchesLevelRequirement(
  courseId: string,
  department: string,
  minLevel: number,
  maxLevel: number | undefined,
  courseDetailsMap?: Map<string, Course>
): boolean {
  // Check if the course itself matches
  const [courseDept, courseNumber] = courseId.split(' ');
  const courseNum = parseInt(courseNumber);

  if (courseDept === department && !isNaN(courseNum)) {
    if (courseNum >= minLevel && (!maxLevel || courseNum <= maxLevel)) {
      return true;
    }
  }

  // Check if the course has a "same as" equivalent that matches
  if (courseDetailsMap) {
    const courseDetails = courseDetailsMap.get(courseId);
    if (courseDetails?.same_as_course_id) {
      const [sameAsDept, sameAsNumber] = courseDetails.same_as_course_id.split(' ');
      const sameAsNum = parseInt(sameAsNumber);

      if (sameAsDept === department && !isNaN(sameAsNum)) {
        if (sameAsNum >= minLevel && (!maxLevel || sameAsNum <= maxLevel)) {
          return true;
        }
      }
    }

    // Also check if any course that lists this course as "same as" matches
    for (const [otherCourseId, otherCourse] of courseDetailsMap.entries()) {
      if (otherCourse.same_as_course_id === courseId) {
        const [otherDept, otherNumber] = otherCourseId.split(' ');
        const otherNum = parseInt(otherNumber);

        if (otherDept === department && !isNaN(otherNum)) {
          if (otherNum >= minLevel && (!maxLevel || otherNum <= maxLevel)) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

export interface RequirementProgress {
  id: string;
  title: string;
  isRequired: boolean;
  sectionType: string;
  totalRequirements: number;
  completedRequirements: number;
  requirements: RequirementItemProgress[];
}

export interface RequirementItemProgress {
  id: string;
  name: string;
  isCompleted: boolean;
  courseOptions: CourseOption[];
  expression: any;
  completedCourses: string[];
  requiredCount?: number;
  completedCount: number;
}

export interface CourseOption {
  courseId: string;
  courseName?: string;
  credits?: string;
  isCompleted: boolean;
  isRequired: boolean;
}

export interface CourseRequirementMatch {
  courseId: string;
  requirementIds: string[];
  requirementTitles: string[];
}

export function calculateRequirementProgress(
  programs: Program[],
  completedCourses: string[]
): RequirementProgress[] {
  const progress: RequirementProgress[] = [];

  for (const program of programs) {
    if (!program.requirements) continue;

    for (const section of program.requirements) {
      const requirementProgress: RequirementProgress = {
        id: section.id,
        title: section.title,
        isRequired: section.isRequired,
        sectionType: section.sectionType,
        totalRequirements: section.requirements.length,
        completedRequirements: 0,
        requirements: []
      };

      for (const requirement of section.requirements) {
        // Debug log to see the structure
        console.log('Processing requirement:', requirement.name, requirement.expression);

        let courseOptions = extractCourseOptionsFromExpression(requirement.expression, completedCourses);

        // If no courses found but we have an expression, create a placeholder
        if (courseOptions.length === 0 && requirement.expression) {
          console.warn('No courses extracted for requirement:', requirement.name, requirement.expression);
          // Try to extract any course IDs from the expression string or object
          const courseIds = extractCourseIdsFromAnyFormat(requirement.expression);
          courseOptions = courseIds.map(courseId => ({
            courseId,
            courseName: courseId, // Fallback to course ID as name
            credits: '3',
            isCompleted: completedCourses.includes(courseId),
            isRequired: true
          }));
        }

        const completedCourseIds = courseOptions.filter(opt => opt.isCompleted).map(opt => opt.courseId);
        const isCompleted = evaluateRequirement(requirement.expression, completedCourses);
        const requiredCount = getRequiredCountFromExpression(requirement.expression);
        const completedCount = completedCourseIds.length;

        requirementProgress.requirements.push({
          id: requirement.id,
          name: requirement.name,
          isCompleted,
          courseOptions,
          expression: requirement.expression,
          completedCourses: completedCourseIds,
          requiredCount,
          completedCount
        });

        if (isCompleted) {
          requirementProgress.completedRequirements++;
        }
      }

      progress.push(requirementProgress);
    }
  }

  return progress;
}

export function findCourseRequirementMatches(
  courseId: string,
  programs: Program[]
): CourseRequirementMatch[] {
  const matches: CourseRequirementMatch[] = [];

  for (const program of programs) {
    if (!program.requirements) continue;

    const requirementIds: string[] = [];
    const requirementTitles: string[] = [];

    for (const section of program.requirements) {
      for (const requirement of section.requirements) {
        if (courseMatchesRequirement(courseId, requirement.expression)) {
          requirementIds.push(requirement.id);
          requirementTitles.push(`${section.title}: ${requirement.name}`);
        }
      }
    }

    if (requirementIds.length > 0) {
      matches.push({
        courseId,
        requirementIds,
        requirementTitles
      });
    }
  }

  return matches;
}

function evaluateRequirement(expression: any, completedCourses: string[]): boolean {
  if (!expression) return false;

  switch (expression.type) {
    case 'course':
      const courseId = expression.course?.id || expression.course_id || expression.courseId;
      return courseId ? completedCourses.includes(courseId) : false;

    case 'group':
      switch (expression.operator) {
        case 'AND':
          return expression.children?.every((child: any) =>
            evaluateRequirement(child, completedCourses)
          ) || false;

        case 'OR':
          return expression.children?.some((child: any) =>
            evaluateRequirement(child, completedCourses)
          ) || false;

        case 'CHOOSE_N':
          const validChoices = expression.children?.filter((child: any) =>
            evaluateRequirement(child, completedCourses)
          ) || [];
          return validChoices.length >= (expression.selectCount || 1);

        default:
          // Default to AND behavior
          return expression.children?.every((child: any) =>
            evaluateRequirement(child, completedCourses)
          ) || false;
      }

    case 'level':
      // Level requirements are harder to evaluate without course catalog data
      // For now, return false (not completed)
      return false;

    case 'and':
      return expression.children?.every((child: any) =>
        evaluateRequirement(child, completedCourses)
      ) || false;

    case 'or':
      return expression.children?.some((child: any) =>
        evaluateRequirement(child, completedCourses)
      ) || false;

    case 'count':
      const validOptions = expression.children?.filter((child: any) =>
        evaluateRequirement(child, completedCourses)
      ) || [];
      return validOptions.length >= (expression.min || 1);

    case 'credits':
      const creditOptions = expression.children?.filter((child: any) =>
        evaluateRequirement(child, completedCourses)
      ) || [];
      const totalCredits = creditOptions.reduce((sum: number, option: any) => {
        const credits = extractCreditsFromExpression(option);
        return sum + credits;
      }, 0);
      return totalCredits >= (expression.min || 0);

    default:
      return false;
  }
}

function courseMatchesRequirement(courseId: string, expression: any): boolean {
  if (!expression) return false;

  switch (expression.type) {
    case 'course':
      const exprCourseId = expression.course?.id || expression.course_id || expression.courseId;
      return exprCourseId === courseId;

    case 'group':
    case 'and':
    case 'or':
    case 'count':
    case 'credits':
      return expression.children?.some((child: any) =>
        courseMatchesRequirement(courseId, child)
      ) || false;

    case 'level':
      // Check if courseId matches the department and level criteria
      const dept = expression.department;
      const minLevel = expression.minLevel;
      const maxLevel = expression.maxLevel;
      const excludeCourses = expression.excludeCourses || [];

      // Skip excluded courses
      if (excludeCourses.includes(courseId)) {
        return false;
      }

      if (courseId.startsWith(dept + ' ')) {
        const courseNumber = parseInt(courseId.split(' ')[1]);
        const matchesMin = courseNumber >= minLevel;
        const matchesMax = !maxLevel || courseNumber <= maxLevel;
        return matchesMin && matchesMax;
      }
      return false;

    default:
      return false;
  }
}

function extractCoursesFromExpression(expression: any): string[] {
  if (!expression) return [];

  switch (expression.type) {
    case 'course':
      const courseId = expression.course?.id || expression.course_id || expression.courseId;
      return courseId ? [courseId] : [];

    case 'group':
    case 'and':
    case 'or':
    case 'count':
    case 'credits':
      return expression.children?.flatMap((child: any) =>
        extractCoursesFromExpression(child)
      ) || [];

    case 'level':
      // Level requirements don't specify specific courses
      return [];

    default:
      return [];
  }
}

function extractCourseOptionsFromExpression(expression: any, completedCourses: string[]): CourseOption[] {
  if (!expression) return [];

  // Handle different expression formats
  switch (expression.type) {
    case 'course':
      // Handle the actual data structure from the API
      const courseId = expression.course?.id || expression.course_id || expression.courseId;
      const courseName = expression.course?.name || expression.name || expression.courseName;
      const credits = expression.course?.credits || expression.credits || '3';

      if (courseId) {
        return [{
          courseId,
          courseName,
          credits,
          isCompleted: completedCourses.includes(courseId),
          isRequired: true
        }];
      }
      return [];

    case 'group':
      // Handle 'group' type with operator
      const groupOptions = expression.children?.flatMap((child: any) =>
        extractCourseOptionsFromExpression(child, completedCourses)
      ) || [];

      // Mark requirement status based on operator
      switch (expression.operator) {
        case 'AND':
          return groupOptions.map((option: CourseOption) => ({ ...option, isRequired: true }));
        case 'OR':
        case 'CHOOSE_N':
          return groupOptions.map((option: CourseOption) => ({ ...option, isRequired: false }));
        default:
          return groupOptions;
      }

    case 'level':
      // Handle level requirements (e.g., "5 courses at 400+ level")
      return [{
        courseId: `${expression.department} ${expression.minLevel}+`,
        courseName: `${expression.courseCount} courses at ${expression.minLevel}+ level in ${expression.department}`,
        credits: String(expression.minCredits || 3),
        isCompleted: false, // Can't easily determine completion for level requirements
        isRequired: false
      }];

    case 'and':
      const andOptions = expression.children?.flatMap((child: any) =>
        extractCourseOptionsFromExpression(child, completedCourses)
      ) || [];
      return andOptions.map((option: CourseOption) => ({ ...option, isRequired: true }));

    case 'or':
    case 'count':
    case 'credits':
      const options = expression.children?.flatMap((child: any) =>
        extractCourseOptionsFromExpression(child, completedCourses)
      ) || [];

      // For OR/COUNT/CREDITS, mark all as not strictly required (user can choose)
      return options.map((option: CourseOption) => ({
        ...option,
        isRequired: false
      }));

    default:
      // If no type is specified, check if this looks like a course object
      if (expression.course_id || expression.courseId || expression.course?.id) {
        const courseId = expression.course?.id || expression.course_id || expression.courseId;
        return [{
          courseId,
          courseName: expression.course?.name || expression.name || expression.courseName || courseId,
          credits: expression.course?.credits || expression.credits || '3',
          isCompleted: completedCourses.includes(courseId),
          isRequired: true
        }];
      }

      // If expression has children but no type, recursively process children
      if (expression.children) {
        return expression.children.flatMap((child: any) =>
          extractCourseOptionsFromExpression(child, completedCourses)
        );
      }

      console.warn('Unknown expression format:', expression);
      return [];
  }
}

function getRequiredCountFromExpression(expression: any): number | undefined {
  if (!expression) return undefined;

  switch (expression.type) {
    case 'course':
      return 1;

    case 'group':
      switch (expression.operator) {
        case 'AND':
          return expression.children?.length || 0;
        case 'OR':
          return 1;
        case 'CHOOSE_N':
          return expression.selectCount || 1;
        default:
          return expression.children?.length || 0;
      }

    case 'level':
      return expression.courseCount || 1;

    case 'and':
      return expression.children?.length || 0;

    case 'or':
      return 1;

    case 'count':
      return expression.min || 1;

    case 'credits':
      return undefined; // Credits-based, not count-based

    default:
      return undefined;
  }
}

function extractCreditsFromExpression(expression: any): number {
  if (!expression) return 0;

  switch (expression.type) {
    case 'course':
      return parseInt(expression.credits) || 3;

    case 'and':
      return expression.children?.reduce((sum: number, child: any) =>
        sum + extractCreditsFromExpression(child), 0
      ) || 0;

    case 'or':
    case 'count':
    case 'credits':
      return expression.children?.map((child: any) =>
        extractCreditsFromExpression(child)
      ).sort((a: number, b: number) => b - a)[0] || 0;

    default:
      return 0;
  }
}

export function getRecommendedCourses(
  programs: Program[],
  completedCourses: string[],
  plannedCourses: PlannedCourse[]
): string[] {
  const allCourses = [...completedCourses, ...plannedCourses.map(c => c.course_id)];
  const recommended: Set<string> = new Set();

  for (const program of programs) {
    if (!program.requirements) continue;

    for (const section of program.requirements) {
      for (const requirement of section.requirements) {
        if (!evaluateRequirement(requirement.expression, allCourses)) {
          const availableCourses = extractCoursesFromExpression(requirement.expression);
          for (const courseId of availableCourses) {
            if (!allCourses.includes(courseId)) {
              recommended.add(courseId);
            }
          }
        }
      }
    }
  }

  return Array.from(recommended);
}

function extractCourseIdsFromAnyFormat(expression: any): string[] {
  const courseIds: string[] = [];

  function traverse(obj: any): void {
    if (!obj) return;

    // Check if this object has course ID fields
    if (obj.course_id || obj.courseId) {
      courseIds.push(obj.course_id || obj.courseId);
    }

    // If it's a string that looks like a course ID
    if (typeof obj === 'string' && /^[A-Z]{3,4}\s*\d{3}/.test(obj)) {
      courseIds.push(obj);
    }

    // Recursively check all properties
    if (typeof obj === 'object') {
      Object.values(obj).forEach(value => {
        if (Array.isArray(value)) {
          value.forEach(traverse);
        } else {
          traverse(value);
        }
      });
    }
  }

  traverse(expression);
  return [...new Set(courseIds)]; // Remove duplicates
}

// Enhanced requirement evaluation system
export function evaluateRequirementTree(
  expression: any,
  completedCourses: string[],
  plannedCourses: PlannedCourse[] = [],
  courseDetailsMap?: Map<string, Course>
): RequirementEvaluation {
  const allCoursesInPlan = [...completedCourses, ...plannedCourses.map(c => c.course_id)];

  if (!expression) {
    return createEmptyRequirementEvaluation('unknown', 'Unknown Requirement');
  }

  const evaluation = processRequirementNode(expression, completedCourses, allCoursesInPlan, courseDetailsMap);

  return evaluation;
}

function processRequirementNode(
  node: any,
  completedCourses: string[],
  allPlannedCourses: string[],
  courseDetailsMap?: Map<string, Course>
): RequirementEvaluation {
  if (!node) {
    return createEmptyRequirementEvaluation('empty', 'Empty Requirement');
  }

  switch (node.type) {
    case 'course':
      return processCourseRequirement(node, completedCourses, courseDetailsMap);

    case 'group':
      return processGroupRequirement(node, completedCourses, allPlannedCourses, courseDetailsMap);

    case 'level':
      return processLevelRequirement(node, completedCourses, allPlannedCourses, courseDetailsMap);

    default:
      // Try to infer the type
      if (node.course) {
        return processCourseRequirement(node, completedCourses, courseDetailsMap);
      } else if (node.children) {
        return processGroupRequirement(node, completedCourses, allPlannedCourses, courseDetailsMap);
      } else if (node.minLevel || node.department) {
        return processLevelRequirement(node, completedCourses, allPlannedCourses, courseDetailsMap);
      }

      return createEmptyRequirementEvaluation(node.id || 'unknown', 'Unknown Requirement Type');
  }
}

function processCourseRequirement(
  node: any,
  completedCourses: string[],
  courseDetailsMap?: Map<string, Course>
): RequirementEvaluation {
  const course = node.course || node;
  const courseId = course.id || course.course_id || course.courseId;
  const courseName = course.name || course.courseName || courseId;

  if (!courseId) {
    return createEmptyRequirementEvaluation('invalid-course', 'Invalid Course');
  }

  // Check if the course is completed directly OR if a "same as" equivalent is completed
  let isCompleted = completedCourses.includes(courseId);

  if (!isCompleted && courseDetailsMap) {
    // Check if any completed course is "same as" this course
    for (const completedCourseId of completedCourses) {
      const completedCourseDetails = courseDetailsMap.get(completedCourseId);

      // If the completed course is same as the required course
      if (completedCourseDetails?.same_as_course_id === courseId) {
        isCompleted = true;
        break;
      }

      // If the required course is same as the completed course
      const requiredCourseDetails = courseDetailsMap.get(courseId);
      if (requiredCourseDetails?.same_as_course_id === completedCourseId) {
        isCompleted = true;
        break;
      }
    }
  }

  return {
    id: courseId,
    name: courseId, // Use course ID (e.g., "COMP 210") instead of course name
    type: 'simple',
    isCompleted,
    completionStatus: {
      completed: isCompleted ? 1 : 0,
      required: 1,
      percentage: isCompleted ? 100 : 0,
      isFullyCompleted: isCompleted,
      partiallyCompleted: false
    },
    options: [{
      type: 'course',
      id: courseId,
      name: courseId, // Use course ID for consistency
      isCompleted,
      isRequired: true,
      credits: course.credits ? parseInt(course.credits) : 3
    }],
    description: `Complete ${courseId}`,
    requiredCount: 1,
    completedCount: isCompleted ? 1 : 0,
    expression: node
  };
}

function processGroupRequirement(
  node: any,
  completedCourses: string[],
  allPlannedCourses: string[],
  courseDetailsMap?: Map<string, Course>
): RequirementEvaluation {
  const operator = node.operator || 'AND';
  const children = node.children || [];

  if (children.length === 0) {
    return createEmptyRequirementEvaluation(node.id || 'empty-group', 'Empty Group');
  }

  const childEvaluations = children.map((child: any) =>
    processRequirementNode(child, completedCourses, allPlannedCourses, courseDetailsMap)
  );

  switch (operator) {
    case 'OR':
      return processOrGroup(node.id, childEvaluations, node);

    case 'AND':
      return processAndGroup(node.id, childEvaluations, node);

    case 'CHOOSE_N':
      const selectCount = node.selectCount || 1;
      return processChooseNGroup(node.id, childEvaluations, selectCount, node);

    default:
      // Default to AND behavior
      return processAndGroup(node.id, childEvaluations, node);
  }
}

function processOrGroup(
  groupId: string,
  childEvaluations: RequirementEvaluation[],
  originalNode: any
): RequirementEvaluation {
  // OR group: only need one child to be completed
  const completedChildren = childEvaluations.filter(child => child.isCompleted);
  const isCompleted = completedChildren.length > 0;

  // Create options from children - keep AND groups together as single options
  const allOptions: RequirementOption[] = childEvaluations.map(child => {
    // If child is an AND group or has multiple options, keep it as a grouped option
    if (child.type === 'group' || child.options.length > 1) {
      return {
        type: 'group',
        id: child.name,
        name: child.name,
        isCompleted: child.isCompleted,
        isRequired: false,
        alternatives: child.options
      };
    } else {
      // Single course - return it directly
      return {
        ...child.options[0],
        isRequired: false
      };
    }
  });

  // Generate meaningful name from course options
  const courseNames = childEvaluations
    .map(child => {
      // Extract course ID from child name or options
      if (child.type === 'simple' && child.options.length > 0) {
        return child.options[0].id || child.name;
      }
      return child.name;
    })
    .filter(name => name && !name.startsWith('Choose') && !name.startsWith('Complete'))
    .slice(0, 3); // Limit to first 3 for readability

  const meaningfulName = courseNames.length > 0
    ? courseNames.join(' OR ')
    : `Choose one of ${childEvaluations.length} options`;

  return {
    id: meaningfulName,
    name: meaningfulName,
    type: 'group',
    isCompleted,
    completionStatus: {
      completed: isCompleted ? 1 : 0,
      required: 1,
      percentage: isCompleted ? 100 : 0,
      isFullyCompleted: isCompleted,
      partiallyCompleted: false
    },
    options: [{
      type: 'group',
      id: meaningfulName,
      name: meaningfulName,
      isCompleted,
      isRequired: true,
      alternatives: allOptions
    }],
    description: `Complete any one of: ${childEvaluations.map(c => c.name).join(', ')}`,
    requiredCount: 1,
    completedCount: isCompleted ? 1 : 0,
    expression: originalNode
  };
}

function processAndGroup(
  groupId: string,
  childEvaluations: RequirementEvaluation[],
  originalNode: any
): RequirementEvaluation {
  // AND group: all children must be completed
  const completedCount = childEvaluations.filter(child => child.isCompleted).length;
  const totalRequired = childEvaluations.length;
  const isCompleted = completedCount === totalRequired;

  // Combine all options from children
  const allOptions: RequirementOption[] = [];
  childEvaluations.forEach(child => {
    child.options.forEach(option => {
      allOptions.push({
        ...option,
        isRequired: true // In AND group, all options are required
      });
    });
  });

  // Generate meaningful name from child course names
  const courseNames = childEvaluations
    .map(child => {
      // Extract course ID from child
      if (child.type === 'simple' && child.options.length > 0) {
        return child.options[0].id || child.name;
      }
      return child.name;
    })
    .filter(name => name && !name.startsWith('Complete'));

  const meaningfulName = courseNames.length > 0
    ? courseNames.join(' AND ')
    : `Complete all ${totalRequired} requirements`;

  return {
    id: meaningfulName,
    name: meaningfulName,
    type: 'group',
    isCompleted,
    completionStatus: {
      completed: completedCount,
      required: totalRequired,
      percentage: totalRequired > 0 ? (completedCount / totalRequired) * 100 : 0,
      isFullyCompleted: isCompleted,
      partiallyCompleted: completedCount > 0 && completedCount < totalRequired
    },
    options: allOptions,
    description: `Complete all: ${childEvaluations.map(c => c.name).join(', ')}`,
    requiredCount: totalRequired,
    completedCount,
    expression: originalNode
  };
}

function processChooseNGroup(
  groupId: string,
  childEvaluations: RequirementEvaluation[],
  selectCount: number,
  originalNode: any
): RequirementEvaluation {
  const completedCount = childEvaluations.filter(child => child.isCompleted).length;
  const isCompleted = completedCount >= selectCount;

  // Create options from children - keep AND groups together as single options
  const allOptions: RequirementOption[] = childEvaluations.map(child => {
    // If child is an AND group or has multiple options, keep it as a grouped option
    if (child.type === 'group' || child.options.length > 1) {
      return {
        type: 'group',
        id: child.name,
        name: child.name,
        isCompleted: child.isCompleted,
        isRequired: false,
        alternatives: child.options
      };
    } else {
      // Single course - return it directly
      return {
        ...child.options[0],
        isRequired: false
      };
    }
  });

  // Simple, clean name for Choose N requirements
  const meaningfulName = `Choose ${selectCount} from ${childEvaluations.length} options`;

  return {
    id: meaningfulName,
    name: meaningfulName,
    type: 'group',
    isCompleted,
    completionStatus: {
      completed: Math.min(completedCount, selectCount),
      required: selectCount,
      percentage: selectCount > 0 ? (Math.min(completedCount, selectCount) / selectCount) * 100 : 0,
      isFullyCompleted: isCompleted,
      partiallyCompleted: completedCount > 0 && completedCount < selectCount
    },
    options: [{
      type: 'group',
      id: meaningfulName,
      name: meaningfulName,
      isCompleted,
      isRequired: true,
      alternatives: allOptions
    }],
    description: `Complete any ${selectCount} of: ${childEvaluations.map(c => c.name).join(', ')}`,
    requiredCount: selectCount,
    completedCount: Math.min(completedCount, selectCount),
    expression: originalNode
  };
}

function processLevelRequirement(
  node: any,
  completedCourses: string[],
  allPlannedCourses: string[],
  courseDetailsMap?: Map<string, Course>
): RequirementEvaluation {
  const department = node.department || '';
  const minLevel = node.minLevel || 100;
  const maxLevel = node.maxLevel;
  const requiredCount = node.courseCount || 1;
  const minCredits = node.minCredits || 3;
  const excludeCourses = node.excludeCourses || [];

  // Find courses that match the level requirement
  // Note: For "same as" courses, we check if either the course itself OR its equivalent satisfies the requirement
  // Use a Set to deduplicate courses
  const matchingCoursesSet = new Set<string>();
  allPlannedCourses.forEach(courseId => {
    // Skip excluded courses
    if (excludeCourses.includes(courseId)) return;

    // Check if course matches level requirement
    if (!courseMatchesLevelRequirement(courseId, department, minLevel, maxLevel, courseDetailsMap)) {
      return;
    }

    // Check if course meets minimum credit requirement
    if (courseDetailsMap) {
      const courseDetails = courseDetailsMap.get(courseId);
      const courseCredits = courseDetails?.credits ? parseInt(courseDetails.credits) : 3;
      if (courseCredits < minCredits) return;
    }

    matchingCoursesSet.add(courseId);
  });
  const matchingCourses = Array.from(matchingCoursesSet);

  const completedMatchingCourses = matchingCourses.filter(courseId =>
    completedCourses.includes(courseId)
  );

  const isCompleted = completedMatchingCourses.length >= requiredCount;
  const completedCount = Math.min(completedMatchingCourses.length, requiredCount);

  // Debug logging for level requirements
  if (department === 'COMP' && minLevel >= 400) {
    console.log('Level requirement evaluation:', {
      department,
      minLevel,
      requiredCount,
      excludeCourses,
      matchingCourses,
      completedMatchingCourses,
      completedCount,
      isCompleted
    });
  }

  const levelDescription = maxLevel
    ? `${minLevel}-${maxLevel}`
    : `${minLevel}+`;

  const meaningfulName = `${requiredCount} ${department} ${levelDescription} level courses`;

  return {
    id: meaningfulName,
    name: meaningfulName,
    type: 'level',
    isCompleted,
    completionStatus: {
      completed: completedCount,
      required: requiredCount,
      percentage: requiredCount > 0 ? (completedCount / requiredCount) * 100 : 0,
      isFullyCompleted: isCompleted,
      partiallyCompleted: completedCount > 0 && completedCount < requiredCount
    },
    options: [{
      type: 'level',
      id: meaningfulName,
      name: meaningfulName,
      isCompleted,
      isRequired: true,
      department,
      minLevel,
      maxLevel,
      courseCount: requiredCount,
      minCredits,
      excludeCourses,
      matchingCourses
    }],
    description: `Complete ${requiredCount} ${department} courses numbered ${levelDescription}${excludeCourses.length > 0 ? ` (excluding ${excludeCourses.join(', ')})` : ''}`,
    requiredCount,
    completedCount,
    expression: node
  };
}

function createEmptyRequirementEvaluation(id: string, name: string): RequirementEvaluation {
  return {
    id,
    name,
    type: 'simple',
    isCompleted: false,
    completionStatus: {
      completed: 0,
      required: 1,
      percentage: 0,
      isFullyCompleted: false,
      partiallyCompleted: false
    },
    options: [],
    description: name,
    requiredCount: 1,
    completedCount: 0,
    expression: null
  };
}

function generateUniqueId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Enhanced requirement progress calculation
export function calculateEnhancedRequirementProgress(
  programs: Program[],
  completedCourses: string[],
  plannedCourses: PlannedCourse[] = [],
  courseDetailsMap?: Map<string, Course>
): RequirementProgress[] {
  const progress: RequirementProgress[] = [];

  for (const program of programs) {
    if (!program.requirements) continue;

    for (const section of program.requirements) {
      const enhancedRequirements: RequirementEvaluation[] = [];

      // First pass: collect all explicitly required courses in this section
      const explicitlyRequiredCourses = new Set<string>();

      for (const requirement of section.requirements) {
        // Extract courses from the expression tree
        const extractCourses = (expr: any): void => {
          if (!expr) return;
          if (expr.type === 'course') {
            const courseId = expr.course?.id || expr.course_id || expr.courseId;
            if (courseId) explicitlyRequiredCourses.add(courseId);
          } else if (expr.children) {
            expr.children.forEach((child: any) => extractCourses(child));
          }
        };
        extractCourses(requirement.expression);
      }

      // Second pass: process requirements and exclude explicitly required courses from level requirements
      for (const requirement of section.requirements) {
        // If this is a level requirement, add explicit courses to excludeCourses
        if (requirement.expression?.type === 'level') {
          const currentExcludes = requirement.expression.excludeCourses || [];
          requirement.expression.excludeCourses = Array.from(new Set([
            ...currentExcludes,
            ...Array.from(explicitlyRequiredCourses)
          ]));
        }

        const evaluation = evaluateRequirementTree(
          requirement.expression,
          completedCourses,
          plannedCourses,
          courseDetailsMap
        );

        // Override name if requirement has a custom name
        if (requirement.name && requirement.name !== evaluation.name) {
          evaluation.name = requirement.name;
        }

        // Check if this is a top-level AND group wrapper (like "Core Requirements")
        // If so, flatten it and add each child as a separate requirement
        if (
          evaluation.type === 'group' &&
          requirement.expression?.operator === 'AND' &&
          requirement.expression?.children &&
          requirement.expression.children.length > 0
        ) {
          // Process each child as a separate requirement
          for (const child of requirement.expression.children) {
            // Also apply excludeCourses to level requirements in children
            if (child.type === 'level') {
              const currentExcludes = child.excludeCourses || [];
              child.excludeCourses = Array.from(new Set([
                ...currentExcludes,
                ...Array.from(explicitlyRequiredCourses)
              ]));
            }

            const childEvaluation = evaluateRequirementTree(
              child,
              completedCourses,
              plannedCourses,
              courseDetailsMap
            );
            enhancedRequirements.push(childEvaluation);
          }
        } else {
          enhancedRequirements.push(evaluation);
        }
      }

      // Convert enhanced evaluations back to the original format for compatibility
      const requirementItems: RequirementItemProgress[] = enhancedRequirements.map(evaluation => {
        let courseOptions: CourseOption[] = [];
        let completedCoursesForReq: string[] = [];

        if (evaluation.type === 'level') {
          // For level requirements, extract the matching courses
          const levelOption = evaluation.options[0];
          if (levelOption && 'matchingCourses' in levelOption && levelOption.matchingCourses) {
            // Create course options from matching courses (deduplicate using Set)
            const matchingCourses = Array.from(new Set(levelOption.matchingCourses));
            const completedMatchingCourses = Array.from(new Set(
              matchingCourses.filter(courseId => completedCourses.includes(courseId))
            ));

            courseOptions = completedMatchingCourses.map(courseId => ({
              courseId,
              courseName: courseDetailsMap?.get(courseId)?.name || courseId,
              credits: courseDetailsMap?.get(courseId)?.credits || '3',
              isCompleted: true,
              isRequired: false
            }));

            completedCoursesForReq = completedMatchingCourses;
          }
        } else if (evaluation.type === 'group' && evaluation.options[0]?.alternatives) {
          // For group requirements with alternatives (OR/CHOOSE_N)
          const alternatives = evaluation.options[0].alternatives;
          courseOptions = alternatives.map(alt => ({
            courseId: alt.id,
            courseName: alt.name,
            credits: alt.credits?.toString() || '3',
            isCompleted: alt.isCompleted,
            isRequired: alt.isRequired
          }));
          completedCoursesForReq = alternatives
            .filter(alt => alt.isCompleted)
            .map(alt => alt.id);
        } else {
          // For simple requirements or regular groups
          courseOptions = evaluation.options.map(option => ({
            courseId: option.id,
            courseName: option.name,
            credits: option.credits?.toString() || '3',
            isCompleted: option.isCompleted,
            isRequired: option.isRequired
          }));
          completedCoursesForReq = evaluation.options
            .filter(opt => opt.isCompleted)
            .map(opt => opt.id);
        }

        return {
          id: evaluation.id,
          name: evaluation.name,
          isCompleted: evaluation.isCompleted,
          courseOptions,
          expression: evaluation.expression,
          completedCourses: completedCoursesForReq,
          requiredCount: evaluation.requiredCount,
          completedCount: evaluation.completedCount
        };
      });

      // Calculate total and completed requirements properly
      let totalRequirements = 0;
      let completedRequirements = 0;

      for (const evaluation of enhancedRequirements) {
        if (evaluation.type === 'simple') {
          // Simple requirements count as 1
          totalRequirements += 1;
          if (evaluation.isCompleted) {
            completedRequirements += 1;
          }
        } else if (evaluation.type === 'group') {
          // For group requirements (OR/AND), count based on requiredCount
          const required = evaluation.requiredCount || 1;
          const completed = Math.min(evaluation.completedCount, required);
          totalRequirements += required;
          completedRequirements += completed;
        } else if (evaluation.type === 'level') {
          // For level requirements, count based on required course count
          const required = evaluation.requiredCount || 1;
          const completed = Math.min(evaluation.completedCount, required);
          totalRequirements += required;
          completedRequirements += completed;
        } else {
          // Fallback to treating as simple requirement
          totalRequirements += 1;
          if (evaluation.isCompleted) {
            completedRequirements += 1;
          }
        }
      }

      progress.push({
        id: section.id,
        title: section.title,
        isRequired: section.isRequired,
        sectionType: section.sectionType,
        totalRequirements,
        completedRequirements,
        requirements: requirementItems
      });
    }
  }

  return progress;
}