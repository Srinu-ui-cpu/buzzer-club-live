const letters = 'ABCD';
export const HOST_NAMES = { ask: 'Daniel', reveal: 'Maya' };

const speakMath = text => text.replaceAll('×', 'times').replace(/\+(\d+)/g, 'plus $1');

export function hostLines(question) {
  let prompt = question.prompt;
  if (question.kind === 'pattern') prompt += ` Here's the sequence: ${question.detail.values.join(', ')}.`;
  if (question.kind === 'cipher') prompt += ` The coded letters are ${[...question.detail.values[0]].join(', ')}.`;
  if (!question.detail && `${prompt} ${question.choices.join(' ')}`.split(/\s+/u).length <= 23) {
    prompt += ` Your options are ${question.choices.slice(0, 3).join(', ')}, or ${question.choices[3]}.`;
  }

  const option = letters[question.choices.indexOf(question.answer)];
  let answer = `The answer is ${option}.`;
  if (question.kind === 'science') answer += ` ${[...question.answer.toUpperCase()].join(', ')}.`;
  else if (question.kind !== 'rotate') answer += ` ${question.answer}${question.unit ? ' seconds' : ''}.`;
  let explanation = question.explanation;
  if (question.kind === 'science') explanation = explanation.replace(/^.*?\. /u, '');
  if (question.kind === 'element-rank') {
    explanation = `The atomic number tells you the number of protons. ${question.answer} has the ${question.prompt.includes('fewest') ? 'lowest' : 'highest'} atomic number of these four elements.`;
  }
  if (question.kind === 'cipher') explanation = explanation.replace(question.detail.values[0], [...question.detail.values[0]].join(', '));
  return {
    ask: { host: HOST_NAMES.ask, text: prompt },
    reveal: { host: HOST_NAMES.reveal, text: `${answer} ${speakMath(explanation)}` },
  };
}

export function fitSpeech(duration, secondsAvailable) {
  return secondsAvailable > 0 ? Math.max(1, duration / secondsAvailable) : 1;
}
