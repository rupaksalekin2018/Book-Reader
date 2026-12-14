/**
 * A short original sample paper (written for this app) used for the "Try a sample paper"
 * button and in tests. It exercises what real papers use: sections, numbered equations with
 * \eqref, aligned equations, macros, citations, a code listing, an algorithm, a table and lists.
 */
export const SAMPLE_PAPER_TEX = String.raw`\documentclass{article}
\usepackage{amsmath,amssymb,listings,algorithmic}
\newcommand{\R}{\mathbb{R}}
\newcommand{\loss}{\mathcal{L}}
\DeclareMathOperator*{\argmin}{arg\,min}

\title{Gradient Descent, Gently: How a Model Learns One Small Step at a Time}
\author{Read With Me Team \and Sample Author}
\date{2026}

\begin{document}
\maketitle

\begin{abstract}
Gradient descent is the workhorse behind modern machine learning. We explain the idea with
one picture in mind: walking downhill in fog. We derive the update rule, show it in a few lines
of Python, and discuss how the learning rate $\eta$ controls the size of each step.
\end{abstract}

\section{Introduction}
\label{sec:intro}
Training a model means finding parameters $\theta \in \R^d$ that make a loss function small~\cite{cauchy1847,ruder2016}.
The loss measures how wrong the model is. For a dataset of $n$ examples $(x_i, y_i)$ we use the
mean squared error
\begin{equation}
  \loss(\theta) = \frac{1}{n} \sum_{i=1}^{n} \left( f_\theta(x_i) - y_i \right)^2 .
  \label{eq:mse}
\end{equation}
We want $\theta^\star = \argmin_{\theta} \loss(\theta)$, the point at the bottom of the valley.

\section{The update rule}
The gradient $\nabla \loss(\theta)$ points uphill, so we step the other way. With learning rate
$\eta > 0$, each step is
\begin{equation}
  \theta_{t+1} = \theta_t - \eta \, \nabla \loss(\theta_t).
  \label{eq:update}
\end{equation}
For a linear model $f_\theta(x) = \theta^\top x$, the gradient of Equation~\eqref{eq:mse} is
\begin{align}
  \nabla \loss(\theta) &= \frac{2}{n} \sum_{i=1}^{n} (\theta^\top x_i - y_i)\, x_i \\
                       &= \frac{2}{n} X^\top (X\theta - y).
\end{align}

\begin{theorem}[Convergence]
If $\loss$ is convex and its gradient is $L$-Lipschitz, then gradient descent with
$\eta \le 1/L$ satisfies $\loss(\theta_t) - \loss(\theta^\star) \le \frac{\|\theta_0 - \theta^\star\|^2}{2 \eta t}$.
\end{theorem}

\section{In code}
The whole method fits in a few lines. Note how the loop mirrors Equation~\eqref{eq:update}.
\begin{lstlisting}[language=Python]
import numpy as np

def gradient_descent(X, y, learning_rate=0.1, steps=100):
    theta = np.zeros(X.shape[1])
    for step in range(steps):
        error = X @ theta - y
        gradient = 2 * X.T @ error / len(y)
        theta -= learning_rate * gradient
    return theta
\end{lstlisting}

\begin{algorithm}
\caption{Gradient descent}
\begin{algorithmic}
\REQUIRE data $X, y$; learning rate $\eta$; number of steps $T$
\STATE $\theta \gets 0$
\FOR{$t = 1$ to $T$}
\STATE $\theta \gets \theta - \eta \nabla \loss(\theta)$
\ENDFOR
\RETURN $\theta$
\end{algorithmic}
\end{algorithm}

\section{Choosing the learning rate}
On our data, $\eta = 5 \times 10^{-2}$ worked well: each step took about \SI{0.3}{\milli\second} on a laptop,
and the loss fell from $2.4$ to $1.2 \times 10^{-2}$ in 60 steps.
Three things can happen:
\begin{itemize}
  \item If $\eta$ is too small, progress is slow.
  \item If $\eta$ is too large, the steps overshoot and the loss can grow.
  \item In between, the loss falls quickly and smoothly (Table~\ref{tab:lr}).
\end{itemize}

\begin{table}
\centering
\begin{tabular}{lcc}
\toprule
Learning rate & Steps to converge & Final loss \\
\midrule
0.001 & 5000 & 0.012 \\
0.1 & 60 & 0.010 \\
1.5 & diverges & -- \\
\bottomrule
\end{tabular}
\caption{Effect of the learning rate on a small regression problem.}
\label{tab:lr}
\end{table}

\section{Conclusion}
Gradient descent turns learning into many small, careful steps downhill. Section~\ref{sec:intro}
introduced the loss; the rest is repetition.

\begin{thebibliography}{9}
\bibitem{cauchy1847} A. Cauchy. M\'ethode g\'en\'erale pour la r\'esolution des syst\`emes d'\'equations simultan\'ees. 1847.
\bibitem{ruder2016} S. Ruder. An overview of gradient descent optimization algorithms. arXiv:1609.04747, 2016.
\end{thebibliography}
\end{document}
`;
